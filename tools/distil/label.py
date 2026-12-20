import gnubg, json, sys
inp, outp, plies = sys.argv[1], sys.argv[2], int(sys.argv[3])
ci = gnubg.cubeinfo(1, 0, 0, 0, (0, 0), 0, 0)
ec = gnubg.evalcontext(0, plies, 0, 1 if plies else 0, 0.0)
with open(inp) as f, open(outp, "w") as o:
    for line in f:
        r = json.loads(line)
        b = (tuple(r["g"][0]), tuple(r["g"][1]))
        p = gnubg.evaluate(b, ci, ec)
        o.write(json.dumps({"g": r["g"], "t": r["t"], "y": [round(x, 5) for x in p[:5]]}) + "\n")
