"""Builds the bundled puzzle set (backend/src/main/resources/puzzles/lichess-puzzles.csv.gz) from a CSV in
the Lichess puzzle database format (https://database.lichess.org/#puzzles, public domain, CC0).

Keeps well-established puzzles (rating deviation <= 90, popularity >= 70, at least 100 plays) whose every
move is legal, and writes them sorted by id. Run with python-chess installed:

    python3 scripts/build_puzzles.py lichess_db_puzzle.csv backend/src/main/resources/puzzles/lichess-puzzles.csv.gz
"""
import csv
import gzip
import sys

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


def main(src, dst):
    with open(src, newline="") as f:
        rows = [r[:10] for r in csv.reader(f) if r and r[0] != "PuzzleId"]
    kept = sorted((r + [""] * (10 - len(r)) for r in rows if keep(r)), key=lambda r: r[0])
    with gzip.open(dst, "wt", newline="", compresslevel=9) as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(FIELDS)
        w.writerows(kept)
    print(f"{len(kept)} of {len(rows)} puzzles kept")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
