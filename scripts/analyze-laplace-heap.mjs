import { readFile, writeFile } from 'node:fs/promises';
const snapshot = JSON.parse(await readFile(process.argv[2], 'utf8'));
const { nodes, edges, strings } = snapshot;
const width = snapshot.snapshot.meta.node_fields.length;
const types = snapshot.snapshot.meta.node_types[0], edgeTypes = snapshot.snapshot.meta.edge_types[0];
const count = nodes.length / width;
const offsets = new Uint32Array(count + 1), parents = new Int32Array(count).fill(-1), parentEdges = new Uint32Array(count), queue = new Uint32Array(count);
const targets = [];
for (let node = 0; node < count; node++) {
  offsets[node + 1] = offsets[node] + nodes[node * width + 4] * 3;
  const name = strings[nodes[node * width + 1]];
  if ((types[nodes[node * width]] === 'native' && name === 'HTMLDocument') || (process.argv[4] && name === process.argv[4])) targets.push(node);
}
queue[0] = 0; parents[0] = 0; let tail = 1;
for (let head = 0; head < tail; head++) {
  const source = queue[head];
  for (let edge = offsets[source]; edge < offsets[source + 1]; edge += 3) {
    if (edgeTypes[edges[edge]] === 'weak') continue;
    const target = edges[edge + 2] / width;
    if (parents[target] !== -1) continue;
    parents[target] = source; parentEdges[target] = edge; queue[tail++] = target;
  }
}
const describe = node => ({ node, type: types[nodes[node * width]], name: strings[nodes[node * width + 1]].slice(0, 160), selfSize: nodes[node * width + 3] });
const paths = targets.map(target => {
  const path = []; let node = target;
  while (node && parents[node] !== -1 && path.length < 60) {
    const edge = parentEdges[node], type = edgeTypes[edges[edge]];
    path.push({ ...describe(node), via: type === 'element' || type === 'hidden' ? `${type}:${edges[edge + 1]}` : `${type}:${strings[edges[edge + 1]]}` });
    node = parents[node];
  }
  return path.reverse();
});
const summary = { documents: targets.map(describe), strongPaths: paths };
await writeFile(process.argv[3], JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 1));
