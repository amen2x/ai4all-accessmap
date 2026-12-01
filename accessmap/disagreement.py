"""Corners where independent sources contradict each other.

Each source states, for a corner, either ``ramp`` (a curb ramp / step-free kerb)
or ``no_ramp`` (no ramp / raised kerb). Items from different sources are matched
one-to-one within a radius (as in experiment X1), matches are joined into
corners (connected components), and a corner is a *disagreement* when its
sources state different classes. These are the corners most worth checking on
the ground: at least one source is wrong, or the street changed.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from accessmap import agreement as A


class _UnionFind:
    def __init__(self) -> None:
        self.parent: dict[tuple[str, int], tuple[str, int]] = {}

    def find(self, x: tuple[str, int]) -> tuple[str, int]:
        self.parent.setdefault(x, x)
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: tuple[str, int], b: tuple[str, int]) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[max(ra, rb)] = min(ra, rb)


def corners(sources: dict[str, dict[str, Any]], radius: float = 10.0) -> list[dict[str, int]]:
    """Group labelled items from different sources into corners.

    ``sources`` maps a source name to ``{"xy": (n, 2) metres, "label": [...]}``;
    items with a ``None`` label are ignored. Returns one ``{source: item index}``
    dict per corner that has at least two sources.

    >>> s = {"a": {"xy": np.array([[0.0, 0], [100, 0]]), "label": ["ramp", "ramp"]},
    ...      "b": {"xy": np.array([[3.0, 0], [300, 0]]), "label": ["no_ramp", "ramp"]},
    ...      "c": {"xy": np.array([[5.0, 0]]), "label": [None]}}
    >>> corners(s)
    [{'a': 0, 'b': 0}]
    """
    names = sorted(sources)
    keep = {n: [i for i, lab in enumerate(sources[n]["label"]) if lab is not None] for n in names}
    uf = _UnionFind()
    for x, na in enumerate(names):
        for nb in names[x + 1 :]:
            ia, ib = keep[na], keep[nb]
            if not ia or not ib:
                continue
            xa = np.asarray(sources[na]["xy"])[ia]
            xb = np.asarray(sources[nb]["xy"])[ib]
            for i, j, _ in A.match_one_to_one(xa, xb, radius):
                uf.union((na, ia[i]), (nb, ib[j]))
    groups: dict[tuple[str, int], dict[str, int]] = {}
    for node in list(uf.parent):
        root = uf.find(node)
        name, idx = node
        g = groups.setdefault(root, {})
        # One-to-one matching per pair can still chain two items of one source via a third; keep the first.
        g.setdefault(name, idx)
    return sorted((g for g in groups.values() if len(g) >= 2), key=lambda g: sorted(g.items()))


def classify(corner: dict[str, int], sources: dict[str, dict[str, Any]]) -> str:
    """``agree`` or ``disagree`` from the stated classes at one corner.

    >>> s = {"a": {"label": ["ramp"]}, "b": {"label": ["no_ramp"]}}
    >>> classify({"a": 0, "b": 0}, s), classify({"a": 0}, s)
    ('disagree', 'agree')
    """
    labels = {sources[n]["label"][i] for n, i in corner.items()}
    return "disagree" if len(labels) > 1 else "agree"
