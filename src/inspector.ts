export const pct = (x: number) => Math.round(x * 100) + "%";
// Update only changed values so live data never resets scrolling or open sections.
export function fillRows(box: Element, values: string[][]) {
  while (box.childElementCount > values.length) box.lastElementChild!.remove();
  values.forEach((values, i) => {
    const row = box.children[i] ?? box.appendChild(document.createElement("div"));
    row.className = "petRow";
    while (row.childElementCount > values.length) row.lastElementChild!.remove();
    values.forEach((value, j) => {
      const cell = row.children[j] ?? row.appendChild(document.createElement(j ? "b" : "span"));
      if (cell.textContent !== value) cell.textContent = value;
    });
  });
}
export function meter(parent: Element, label: string) {
  const block = document.createElement("div");
  block.innerHTML = '<div class="petRow"><span></span><b></b></div><div class="track"><i></i></div>';
  block.querySelector("span")!.textContent = label;
  parent.append(block);
  return (value: number) => {
    const percent = pct(value), text = block.querySelector("b")!;
    if (text.textContent === percent) return;
    text.textContent = percent;
    block.querySelector("i")!.style.width = percent;
  };
}
