"""Read a batch of Git blobs from stdin. Never load a reviewed module."""

import ast
import json
import math
import operator
import sys

MAX_INT = 2**53 - 1  # exact in the Node report
COMPARE = {ast.Lt: operator.lt, ast.LtE: operator.le, ast.Gt: operator.gt,
           ast.GtE: operator.ge, ast.Eq: operator.eq, ast.NotEq: operator.ne}
ARITHMETIC = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
              ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod}
ALLOWED = (ast.If, ast.Return, ast.Assign, ast.Name, ast.Load, ast.Store, ast.Constant,
           ast.IfExp, ast.Compare, ast.UnaryOp, ast.USub, ast.UAdd, ast.Not, ast.BinOp,
           ast.BoolOp, ast.And, ast.Or, *COMPARE, *ARITHMETIC)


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
            value = expression(right, env)
            if not COMPARE[type(op)](left, value):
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


def integer(node):
    if isinstance(node, ast.Constant) and type(node.value) is int:
        return node.value
    if (isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub)
            and isinstance(node.operand, ast.Constant) and type(node.operand.value) is int):
        return -node.operand.value


def analyze(fn):
    args = fn.args
    params = args.posonlyargs + args.args
    if fn.decorator_list or len(params) != 1 or args.vararg or args.kwarg or args.kwonlyargs:
        return None
    param = params[0].arg
    body = fn.body[1:] if ast.get_docstring(fn, clean=False) is not None else fn.body
    thresholds = set()
    for stmt in body:
        for node in ast.walk(stmt):
            if not isinstance(node, ALLOWED):
                return None
            if isinstance(node, ast.Compare):
                for left, right in zip([node.left] + node.comparators, node.comparators):
                    for arg, limit in ((left, right), (right, left)):
                        if isinstance(arg, ast.Name) and arg.id == param:
                            n = integer(limit)
                            if n is not None and abs(n) <= MAX_INT:
                                thresholds.add(n)
    return param, body, sorted(thresholds)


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
                cases = inputs.setdefault(name, set())
                for n in spec[2]:
                    cases.update(x for x in (n, n-1, n+1) if abs(x) <= MAX_INT)

    results = {}
    remaining = 12000
    for sha, functions in versions.items():
        results[sha] = {}
        for name, spec in functions.items():
            if not spec or not inputs[name]:
                continue
            param, body, thresholds = spec
            values = {}
            for x in sorted(inputs[name]):
                remaining -= 1
                if remaining < 0:
                    return {"error": "Python replay limit exceeded (12000 observations)"}
                try:
                    result = statements(body, {param: x})
                    if result is not NO_RETURN:
                        values[x] = scalar(result)
                except (KeyError, ValueError, ArithmeticError, TypeError, RecursionError):
                    continue  # An absent observation stays distinct from Python None.
            results[sha][name] = {"thresholds": thresholds, "values": values}
    return {"results": results, "errors": errors}


if __name__ == "__main__":
    request = json.loads(sys.stdin.buffer.read())
    print(json.dumps(replay(request), ensure_ascii=True, allow_nan=False))
