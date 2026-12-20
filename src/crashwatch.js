// Avisa o dono do bot por DM quando o Synux volta depois de cair (erro, falta de memória, processo morto).
// Um arquivo marca "estou rodando"; ao desligar normalmente ele é apagado. Se ainda existir na próxima
// partida, a execução anterior não terminou bem.
const fs = require('fs');
const path = require('path');

const FILE = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'execucao.json');

const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return null; } };
const write = (data) => { try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(data)); } catch {} };

let previous = null;
let current = null;

/** Chamar logo no começo: lembra como a execução anterior terminou e marca esta como "rodando". */
function arm() {
  previous = read();
  current = { inicio: new Date().toISOString(), erro: null };
  write(current);

  const note = (err) => { current.erro = String(err?.stack || err).slice(0, 1500); write(current); };
  process.on('unhandledRejection', note);
  process.on('uncaughtException', (err) => {
    console.error('[synux] Erro fatal:', err);
    note(err);
    process.exit(1);
  });
  // Saída normal (systemctl stop/restart) apaga a marca. O heartbeat também encerra com código 0.
  process.on('exit', (code) => { if (code === 0) try { fs.unlinkSync(FILE); } catch {} });
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => { if (process.listenerCount(sig) === 1) process.exit(0); });
  }
}

/** Texto da DM, ou null se a execução anterior terminou normalmente. */
function report() {
  if (!previous) return null;
  const when = previous.inicio ? `<t:${Math.floor(Date.parse(previous.inicio) / 1000)}:f>` : 'antes';
  const why = previous.erro
    ? `Último erro registrado:\n\`\`\`\n${previous.erro.slice(0, 1500)}\n\`\`\``
    : 'Nenhum erro foi registrado: pode ter faltado memória ou o processo foi encerrado à força.';
  return `**O Synux reiniciou depois de cair.**\nA execução que começou ${when} não desligou normalmente.\n${why}`;
}

/** Manda a DM para o dono do aplicativo (ou do time). */
async function notify(client) {
  const text = report();
  if (!text) return;
  const app = await client.application.fetch().catch(() => null);
  const ownerId = app?.owner?.ownerId || app?.owner?.id;
  const user = ownerId && (await client.users.fetch(ownerId).catch(() => null));
  if (!user) return console.warn('[synux] Caí antes, mas não achei o dono para avisar.');
  await user.send(text).catch((e) => console.warn('[synux] Não consegui mandar a DM de queda:', e.message));
}

module.exports = { arm, notify, report };
