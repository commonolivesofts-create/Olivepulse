/**
 * Turns the flat list from GET /employees/tree into nested nodes.
 * Nodes whose manager is not in the list become roots. Children are sorted by name.
 * @param {{ id: number, managerId: number|null, displayName: string }[]} nodes
 * @returns {{ id: number, children: object[] }[]}
 */
export function buildTree(nodes) {
  const byId = new Map(nodes.map((node) => [node.id, { ...node, children: [] }]));
  const roots = [];
  for (const node of byId.values()) {
    const parent = node.managerId == null ? null : byId.get(node.managerId);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const byName = (a, b) => a.displayName.localeCompare(b.displayName);
  const sortDeep = (list) => {
    list.sort(byName);
    for (const node of list) sortDeep(node.children);
    return list;
  };
  return sortDeep(roots);
}

/** Total number of people below a node (direct and indirect). */
export function countDescendants(node) {
  return node.children.reduce((sum, child) => sum + 1 + countDescendants(child), 0);
}
