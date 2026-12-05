"""Builds the bundled puzzle set (backend/src/main/resources/puzzles/lichess-puzzles.csv.gz) from a CSV in
the Lichess puzzle database format (https://database.lichess.org/#puzzles, public domain, CC0).

Keeps well-established puzzles (rating deviation <= 90, popularity >= 70, at least 100 plays) whose every
move is legal, and writes them sorted by id. `--sample N` keeps a random but repeatable N of those (the full
database has millions; the bundle should stay small).

The bundled set (19,398 puzzles) was built from a random sample of 30,000 puzzles of the Lichess database
(https://github.com/redsteadz/PuzzledChess, assets/lichess_db_puzzle.csv), without --sample. Run with
python-chess installed:

    python3 scripts/build_puzzles.py lichess_db_puzzle.csv backend/src/main/resources/puzzles/lichess-puzzles.csv.gz [--sample 20000]

A bundle with more puzzles than the database has is added at the next startup (PuzzleImporter); update the
expected count in PuzzleApiTest along with it.
"""
import argparse
import csv
import gzip
import random

import chess

FIELDS = ["id", "fen", "moves", "rating", "rating_deviation", "popularity", "plays", "themes", "game_url", "opening_tags"]


def keep(row):
    rating, rd, popularity, plays = (int(x) for x in row[3:7])
    if rd > 90 or popularity < 70 or plays < 100:
        return False
    board = chess.Board(row[1])
    for uci in row[2].split():
        move = chess.Move.from_uci(uci)
        if move not in board.legal_moves:
            return False
        board.push(move)
    return len(row[2].split()) >= 2


def main(src, dst, sample=None):
    with open(src, newline="") as f:
        rows = [r[:10] for r in csv.reader(f) if r and r[0] != "PuzzleId"]
    kept = [r + [""] * (10 - len(r)) for r in rows if keep(r)]
    if sample is not None and sample < len(kept):
        kept = random.Random(2026).sample(kept, sample)
    kept.sort(key=lambda r: r[0])
    with gzip.open(dst, "wt", newline="", compresslevel=9) as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(FIELDS)
        w.writerows(kept)
    print(f"{len(kept)} of {len(rows)} puzzles kept")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build the bundled puzzle set")
    parser.add_argument("source", help="CSV in the Lichess puzzle database format")
    parser.add_argument("target", help="the .csv.gz to write")
    parser.add_argument("--sample", type=int, help="keep a repeatable random sample of this many")
    args = parser.parse_args()
    main(args.source, args.target, args.sample)
