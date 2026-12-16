// v-stack: no celular a tabela vira uma lista de cartões (CSS em style.css, table[data-stack]).
// Cada célula ganha o título da coluna em data-label, que aparece como rótulo acima do valor.
// O valor da diretiva é o título da coluna principal (nome do produto, do cliente): ela ocupa a
// largura do cartão e dispensa rótulo. Ex.: <table v-stack="'Cliente'">.
function label(table, { value }) {
  table.dataset.stack = '';
  const titles = [...(table.tHead?.rows[0]?.cells ?? [])].map((th) =>
    th.querySelector('.visually-hidden') ? '' : th.textContent.trim(),
  );
  for (const body of table.tBodies) {
    for (const row of body.rows) {
      [...row.cells].forEach((td, i) => {
        td.dataset.label = titles[i] ?? '';
        td.toggleAttribute('data-main', !!value && titles[i] === value);
      });
    }
  }
}

export const vStack = { mounted: label, updated: label };
