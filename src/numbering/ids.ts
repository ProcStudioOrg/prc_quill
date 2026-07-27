/**
 * Atribuição de identidade estável de cláusula.
 *
 * O `clausulaId` é a âncora de comentários e dos apontamentos do Juiz: ele
 * precisa sobreviver a edição de texto, mudança de nível (Tab/Shift+Tab) e
 * reordenação. Duas operações triviais do usuário produzem ids repetidos —
 * copiar-e-colar uma cláusula e dar Enter no meio de uma.
 *
 * Desempate: por padrão (sem `resolveOwner`), quem aparece PRIMEIRO na ordem
 * do documento mantém o id — é o comportamento histórico, usado no split por
 * Enter (não há como saber ali qual metade é "a original", e ordem de
 * documento é um critério tão bom quanto qualquer outro).
 *
 * Mas para copiar-e-colar isso é ERRADO quando a cópia é colada ANTES do
 * original: a cópia vira a primeira em ordem de documento e rouba o id (e,
 * com ele, os comentários e o parecer pago já ancorados na cláusula
 * original). O caller (module.ts) sabe, por identidade de blot (persistida
 * entre chamadas), qual posição já possuía aquele id ANTES desta edição —
 * `resolveOwner` é o hook para essa informação vencer a ordem de documento.
 */

/** Gerador padrão: `crypto.randomUUID` quando disponível, com fallback. */
export function defaultMakeId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `c-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

/**
 * Recebe os ids atuais das cláusulas EM ORDEM DE DOCUMENTO e devolve os ids
 * finais, na mesma ordem e no mesmo tamanho.
 *
 * - posição sem id (null / '') recebe um id novo;
 * - id repetido: `resolveOwner` decide qual posição do grupo mantém o id
 *   (padrão: a primeira em ordem de documento — ver comentário do módulo);
 *   as demais recebem id novo;
 * - um id gerado nunca colide com um id já presente na lista.
 *
 * @param resolveOwner Dado um id duplicado e as posições (índices, em ordem
 *   de documento) que o carregam, devolve a posição que deve MANTER o id.
 *   Se o índice devolvido não pertencer ao grupo, cai no padrão (primeira
 *   posição) — guarda contra um resolver malformado.
 */
export function assignClausulaIds(
  currentIds: Array<string | null | undefined>,
  makeId: () => string = defaultMakeId,
  resolveOwner: (id: string, candidateIndices: number[]) => number = (_id, candidateIndices) =>
    candidateIndices[0],
): string[] {
  // Todos os ids já presentes contam como "tomados" desde o início, senão um
  // id gerado para a posição 0 poderia colidir com um id existente na 5.
  const taken = new Set<string>();
  for (const id of currentIds) {
    if (id) taken.add(id);
  }

  // Agrupa posições por id ANTES de decidir quem fica com cada um — resolver
  // por grupo (não por primeira-ocorrência-vista) é o que permite o desempate
  // olhar para todas as posições candidatas de uma vez, não só a primeira.
  const groups = new Map<string, number[]>();
  currentIds.forEach((id, i) => {
    if (!id) return;
    const group = groups.get(id);
    if (group) {
      group.push(i);
    } else {
      groups.set(id, [i]);
    }
  });

  const keeperIndex = new Map<number, string>();
  for (const [id, candidateIndices] of groups) {
    if (candidateIndices.length === 1) {
      keeperIndex.set(candidateIndices[0], id);
      continue;
    }
    let winner = resolveOwner(id, candidateIndices);
    if (!candidateIndices.includes(winner)) {
      winner = candidateIndices[0];
    }
    keeperIndex.set(winner, id);
  }

  const freshId = (): string => {
    let id = makeId();
    while (taken.has(id)) id = makeId();
    taken.add(id);
    return id;
  };

  return currentIds.map((id, i) => {
    if (!id) return freshId();
    return keeperIndex.get(i) === id ? id : freshId();
  });
}
