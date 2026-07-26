/**
 * Atribuição de identidade estável de cláusula.
 *
 * O `clausulaId` é a âncora de comentários e dos apontamentos do Juiz: ele
 * precisa sobreviver a edição de texto, mudança de nível (Tab/Shift+Tab) e
 * reordenação. Duas operações triviais do usuário produzem ids repetidos —
 * copiar-e-colar uma cláusula e dar Enter no meio de uma — e nos dois casos
 * a regra é a mesma: quem aparece PRIMEIRO na ordem do documento mantém o
 * id (é a cláusula "original", com os comentários já ancorados nela) e as
 * repetições seguintes são tratadas como cláusulas novas.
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
 * - id repetido: a primeira ocorrência fica, as demais recebem id novo;
 * - um id gerado nunca colide com um id já presente na lista.
 */
export function assignClausulaIds(
  currentIds: Array<string | null | undefined>,
  makeId: () => string = defaultMakeId,
): string[] {
  // Todos os ids já presentes contam como "tomados" desde o início, senão um
  // id gerado para a posição 0 poderia colidir com um id existente na 5.
  const taken = new Set<string>();
  for (const id of currentIds) {
    if (id) taken.add(id);
  }

  const seen = new Set<string>();
  const out: string[] = [];

  const freshId = (): string => {
    let id = makeId();
    while (taken.has(id)) id = makeId();
    taken.add(id);
    return id;
  };

  for (const id of currentIds) {
    if (!id || seen.has(id)) {
      out.push(freshId());
    } else {
      seen.add(id);
      out.push(id);
    }
  }

  return out;
}
