// The players the horde can go after: one on the road, one aboard, either or neither.
export const people = (road, aboard) => [
  ...(road ? [{ id: "p2", ...road, deck: -2 }] : []),
  ...(aboard ? [{ id: "p1", deck: 0, ...aboard }] : []),
];
