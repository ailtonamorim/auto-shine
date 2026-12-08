const { erro } = require('./agendamento-edicao');

const MAX_INT = 2147483647;

function precoEmCentavos(value) {
  // Conversão decimal por dígitos: não soma valores monetários em ponto flutuante.
  const texto = typeof value === 'number' && Number.isFinite(value)
    ? String(value) : typeof value === 'string' ? value.trim() : '';
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(texto);
  if (!match) throw erro(400, 'Informe um preço não negativo com no máximo duas casas decimais.');
  const centavos = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(centavos) || centavos > MAX_INT) throw erro(400, 'Preço acima do limite permitido.');
  return centavos;
}

function duracaoEmMinutos(value) {
  const texto = typeof value === 'string' ? value.trim().toLowerCase() : '';
  let minutos;
  let match;
  if ((match = /^(\d{1,3}):([0-5]\d)$/.exec(texto))) {
    minutos = Number(match[1]) * 60 + Number(match[2]);
  } else if ((match = /^(\d+)\s*(?:min|minuto|minutos)$/.exec(texto))) {
    minutos = Number(match[1]);
  } else if ((match = /^(\d+)\s*(?:h|hora|horas)(?:\s*(\d{1,2})\s*(?:min|minuto|minutos)?)?$/.exec(texto))) {
    if (Number(match[2] || 0) >= 60) throw erro(400, 'Após as horas, informe minutos entre 0 e 59.');
    minutos = Number(match[1]) * 60 + Number(match[2] || 0);
  } else if ((match = /^(\d+)\s*dias?$/.exec(texto))) {
    minutos = Number(match[1]) * 1440;
  }
  if (!Number.isSafeInteger(minutos) || minutos <= 0 || minutos > MAX_INT) {
    throw erro(400, 'Informe a duração como 45 min, 1h, 1h30 ou 1 dia (24 horas).');
  }
  return minutos;
}

/**
 * Duração digitada pelo parceiro ou admin: só no formato HH:MM (horas:minutos), ex.: 00:45, 01:30.
 * Os formatos antigos ("1h30", "45 min") seguem válidos para leitura de serviços já salvos.
 */
function duracaoCadastroValida(value) {
  const texto = typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{2}):(\d{2})$/.exec(texto);
  if (!match || Number(match[2]) > 59) throw erro(400, 'Informe a duração no formato 00:00 (horas:minutos), ex.: 01:30.');
  const minutos = Number(match[1]) * 60 + Number(match[2]);
  if (minutos <= 0) throw erro(400, 'A duração precisa ser maior que 00:00.');
  return texto;
}

function snapshotServico(servico) {
  const servicoNome = typeof servico?.nome === 'string' ? servico.nome.trim() : '';
  if (!servicoNome) throw erro(400, 'Informe o nome do serviço.');
  return {
    servicoNome,
    precoCentavos: precoEmCentavos(servico.preco),
    duracaoMinutos: duracaoEmMinutos(servico.duracao),
  };
}

module.exports = { precoEmCentavos, duracaoEmMinutos, duracaoCadastroValida, snapshotServico };
