import zipfile
import re
import os

ZIP_PATH = "/Users/gds/Desktop/antigravitu_project/xiangqi-studio/data/raw/games_html.zip"
OUT_PGN = "/Users/gds/Desktop/antigravitu_project/xiangqi-studio/data/raw/wxf_43878_with_results.pgn"

TAG_RE = re.compile(r"\[DhtmlXQ_([a-zA-Z0-9_]+)\](.*?)\[/DhtmlXQ_\1\]", re.S)
H3_RE = re.compile(r"<h3>(.*?)</h3>", re.S)

def dhtml_to_uci(movelist: str):
    s = re.sub(r"\D", "", movelist)
    moves = []
    for i in range(0, len(s) - 3, 4):
        fc = int(s[i])
        fr = int(s[i + 1])
        tc = int(s[i + 2])
        tr = int(s[i + 3])
        if 0 <= fc <= 8 and 0 <= tc <= 8 and 0 <= fr <= 9 and 0 <= tr <= 9:
            uci = f"{chr(97 + fc)}{9 - fr}{chr(97 + tc)}{9 - tr}"
            moves.append(uci)
        else:
            break
    return moves

def main():
    count = 0
    res_stats = {"1-0": 0, "0-1": 0, "1/2-1/2": 0, "*": 0}
    with zipfile.ZipFile(ZIP_PATH) as z, open(OUT_PGN, "w", encoding="utf-8") as out:
        for name in z.namelist():
            if not name.endswith(".html"):
                continue
            txt = z.read(name).decode("utf-8", errors="ignore")
            tags = {k.lower(): v.strip() for k, v in TAG_RE.findall(txt)}
            movelist = tags.get("movelist", "")
            if len(movelist) < 24:
                continue
            moves = dhtml_to_uci(movelist)
            if len(moves) < 6:
                continue

            h3_m = H3_RE.search(txt)
            event = (h3_m.group(1).strip() if h3_m else tags.get("event", "")).replace('"', "'")
            if not event:
                event = tags.get("event", "Master Game").replace('"', "'")
            red = tags.get("red", "Unknown").replace('"', "'")
            black = tags.get("black", "Unknown").replace('"', "'")
            date = tags.get("date", "").replace('"', "'")
            raw_res = tags.get("result", "").upper()

            if raw_res in ("W", "1-0", "红胜"):
                res = "1-0"
            elif raw_res in ("L", "0-1", "黑胜", "红负"):
                res = "0-1"
            elif raw_res in ("D", "1/2-1/2", "和棋", "和"):
                res = "1/2-1/2"
            else:
                res = "*"
            res_stats[res] += 1

            out.write(f'[Event "{event}"]\n')
            if date:
                out.write(f'[Date "{date}"]\n')
            out.write(f'[Red "{red}"]\n')
            out.write(f'[Black "{black}"]\n')
            out.write(f'[Result "{res}"]\n\n')

            parts = []
            for idx in range(0, len(moves), 2):
                rnd = idx // 2 + 1
                if idx + 1 < len(moves):
                    parts.append(f"{rnd}. {moves[idx]} {moves[idx+1]}")
                else:
                    parts.append(f"{rnd}. {moves[idx]}")
            out.write(" ".join(parts) + f" {res}\n\n")
            count += 1

    print(f"✅ Extracted {count} games with results: {res_stats}")

if __name__ == "__main__":
    main()
