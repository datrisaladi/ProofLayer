"""Read a batch of Git blobs from stdin. Never load a reviewed module."""

import ast
import json
import math
import operator
import sys

MAX_INT = 2**53 - 1  # exact in the Node report
COMPARE = {ast.Lt: operator.lt, ast.LtE: operator.le, ast.Gt: operator.gt,
           ast.GtE: operator.ge, ast.Eq: operator.eq, ast.NotEq: operator.ne,
           ast.Is: operator.is_, ast.IsNot: operator.is_not}
ARITHMETIC = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
              ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod}
ALLOWED = (ast.If, ast.Return, ast.Assign, ast.Name, ast.Load, ast.Store, ast.Constant,
           ast.IfExp, ast.Compare, ast.UnaryOp, ast.USub, ast.UAdd, ast.Not, ast.BinOp,
           ast.BoolOp, ast.And, ast.Or, ast.In, ast.NotIn, ast.Tuple, ast.List,
           ast.Set, *COMPARE, *ARITHMETIC)


def scalar(value):
    if value is None or type(value) is bool:
        return value
    if type(value) is str and len(value) <= 512:
        return value
    if type(value) is int and abs(value) <= MAX_INT:
        return value
    if type(value) is float and math.isfinite(value):
        return value
    raise ValueError("Unsupported scalar")


def expression(node, env):
    if isinstance(node, ast.Constant):
        return scalar(node.value)
    if isinstance(node, ast.Name):
        return env[node.id]
    if isinstance(node, ast.IfExp):
        return expression(node.body if expression(node.test, env) else node.orelse, env)
    if isinstance(node, ast.Compare):
        left = expression(node.left, env)
        for op, right in zip(node.ops, node.comparators):
            if isinstance(op, (ast.In, ast.NotIn)):
                # analyze() only permits explicit collections of scalar literals.
                value = tuple(literal(item) for item in right.elts)
                matched = (left in value) == isinstance(op, ast.In)
            else:
                value = expression(right, env)
                matched = COMPARE[type(op)](left, value)
            if not matched:
                return False
            left = value
        return True
    if isinstance(node, ast.BoolOp):
        for part in node.values:
            value = expression(part, env)
            if bool(value) == isinstance(node.op, ast.Or):
                break
        return value
    if isinstance(node, ast.UnaryOp):
        value = expression(node.operand, env)
        if isinstance(node.op, ast.Not):
            return not value
        return -value if isinstance(node.op, ast.USub) else +value
    if isinstance(node, ast.BinOp):
        left, right = expression(node.left, env), expression(node.right, env)
        if type(left) in (int, float) and type(right) in (int, float):
            return scalar(ARITHMETIC[type(node.op)](left, right))
    raise ValueError("Unsupported expression")


NO_RETURN = object()


def statements(body, env):
    for stmt in body:
        if isinstance(stmt, ast.Return):
            return expression(stmt.value, env) if stmt.value else None
        if isinstance(stmt, ast.If):
            branch = stmt.body if expression(stmt.test, env) else stmt.orelse
            result = statements(branch, env)
            if result is not NO_RETURN:
                return result
        elif (isinstance(stmt, ast.Assign) and len(stmt.targets) == 1
              and isinstance(stmt.targets[0], ast.Name)):
            env[stmt.targets[0].id] = expression(stmt.value, env)
        else:
            raise ValueError("Unsupported statement")
    return NO_RETURN


NOT_LITERAL = object()


def literal(node):
    """Only exact, bounded scalar values cross the Python/JS boundary."""
    if isinstance(node, ast.Constant):
        value = node.value
        if (value is None or type(value) is bool
                or (type(value) is int and abs(value) <= MAX_INT)
                or (type(value) is str and len(value) <= 512)):
            return value
    if (isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub)
            and isinstance(node.operand, ast.Constant) and type(node.operand.value) is int
            and abs(node.operand.value) <= MAX_INT):
        return -node.operand.value
    return NOT_LITERAL


def singleton(node):
    return isinstance(node, ast.Constant) and (node.value is None or type(node.value) is bool)


def collect_comparison(node, param, thresholds, literals):
    for left, op, right in zip([node.left] + node.comparators, node.ops, node.comparators):
        if isinstance(op, (ast.In, ast.NotIn)):
            if not isinstance(right, (ast.Tuple, ast.List, ast.Set)) or len(right.elts) > 256:
                return False
            if any(literal(item) is NOT_LITERAL for item in right.elts):
                return False
            pairs = ((left, item) for item in right.elts)
        else:
            # Object identity for strings and numbers can depend on interning.
            if isinstance(op, (ast.Is, ast.IsNot)) and not (singleton(left) or singleton(right)):
                return False
            pairs = ((left, right), (right, left))
        for arg, limit in pairs:
            if not isinstance(arg, ast.Name) or arg.id != param:
                continue
            value = literal(limit)
            if type(value) is int:
                thresholds.add(value)
            elif value is not NOT_LITERAL and isinstance(
                    op, (ast.Eq, ast.NotEq, ast.Is, ast.IsNot, ast.In, ast.NotIn)):
                literals[value] = None
    return True


def analyze(fn):
    args = fn.args
    params = args.posonlyargs + args.args
    if fn.decorator_list or len(params) != 1 or args.vararg or args.kwarg or args.kwonlyargs:
        return None
    param = params[0].arg
    body = fn.body[1:] if ast.get_docstring(fn, clean=False) is not None else fn.body
    thresholds = set()
    literals = {}
    for stmt in body:
        for node in ast.walk(stmt):
            if not isinstance(node, ALLOWED):
                return None
            if isinstance(node, ast.Compare) and not collect_comparison(node, param, thresholds, literals):
                return None
    # Probe the default branch as well as named cases. Only observations
    # distinguishing the bug and fix will be retained by the review engine.
    if any(type(x) is str for x in literals):
        for control in ("", "__other__", "unknown"):
            if control not in literals:
                literals[control] = None
                break
    if any(type(x) is bool for x in literals):
        literals[True] = literals[False] = None
    return param, body, sorted(thresholds), list(literals)


def replay(sources):
    # Share inputs across snapshots, so even a refactor removing a comparison
    # is still tested at the old boundary.
    versions, inputs, errors = {}, {}, {}
    for sha, source in sources.items():
        try:
            tree = ast.parse(source)
        except (SyntaxError, ValueError, RecursionError):
            errors[sha] = "Python parse error"
            continue
        functions = versions[sha] = {}
        for fn in tree.body:
            if isinstance(fn, ast.FunctionDef):
                functions[fn.name] = analyze(fn)
        for name, spec in functions.items():
            if spec:
                _, _, thresholds, literals = spec
                cases = inputs.setdefault(name, {})
                # Python treats True and 1 as equal in sets and dictionaries.
                # Keep typed keys, then return pairs to preserve types in JS.
                for x in literals:
                    cases[type(x), x] = x
                for n in thresholds:
                    for x in (n, n-1, n+1):
                        if abs(x) <= MAX_INT:
                            cases[int, x] = x

    results = {}
    remaining = 12000
    for sha, functions in versions.items():
        results[sha] = {}
        for name, spec in functions.items():
            if not spec or not inputs[name]:
                continue
            param, body, thresholds, literals = spec
            values = []
            for x in inputs[name].values():
                remaining -= 1
                if remaining < 0:
                    return {"error": "Python replay limit exceeded (12000 observations)"}
                try:
                    result = statements(body, {param: x})
                    if result is not NO_RETURN:
                        values.append((x, scalar(result)))
                except (KeyError, ValueError, ArithmeticError, TypeError, RecursionError):
                    continue  # An absent observation stays distinct from Python None.
            results[sha][name] = {"thresholds": thresholds, "inputs": literals, "values": values}
    return {"results": results, "errors": errors}


if __name__ == "__main__":
    request = json.loads(sys.stdin.buffer.read())
    print(json.dumps(replay(request), ensure_ascii=True, allow_nan=False))
