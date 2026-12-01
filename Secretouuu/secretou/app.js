import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, doc, collection, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, getDocs, runTransaction, Timestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
// configuração do firebase (copiei do painel)
const firebaseConfig = {
  apiKey: "AIzaSyBmQEmNTM5e5kh6MrJ44WRiD5mM3MdPqXc",
  authDomain: "secretou-af90d.firebaseapp.com",
  projectId: "secretou-af90d",
  storageBucket: "secretou-af90d.firebasestorage.app",
  messagingSenderId: "150003322585",
  appId: "1:150003322585:web:fc238cec3b97ca95f778c8"
};

const firestore = getFirestore(initializeApp(firebaseConfig));
// salas apagam depois de 72 horas
const HORAS_DE_VIDA = 72;
function resumoDoc(s) {
  return { id: s.id, exists: s.exists(), data: () => s.data(), metadata: s.metadata };
}
function resumoColecao(q) {
  return { docs: q.docs.map(x => ({ id: x.id, data: () => x.data() })) };
}
const bancoFirebase = {
  expiraEm(milissegundos) {
    return Timestamp.fromMillis(milissegundos);
  },
  transacao(caminho, calcular) {
    const ref = doc(firestore, caminho);
    return runTransaction(firestore, async function(tx) {
      const snap = await tx.get(ref);
      const novos = calcular(snap.data());
      if (novos) tx.update(ref, novos);
      return novos;
    });
  },
  doc(caminho) {
    const ref = doc(firestore, caminho);
    return {
      get: async () => resumoDoc(await getDoc(ref)),
      set: dados => setDoc(ref, dados),
      update: dados => updateDoc(ref, dados),
      delete: () => deleteDoc(ref),
      onSnapshot: (aoMudar, aoErrar) => onSnapshot(ref, s => aoMudar(resumoDoc(s)), aoErrar)
    };
  },
  collection(caminho) {
    const ref = collection(firestore, caminho);
    return {
      get: async () => resumoColecao(await getDocs(ref)),
      onSnapshot: (aoMudar, aoErrar) => onSnapshot(ref, q => aoMudar(resumoColecao(q)), aoErrar)
    };
  }
};
var tela = document.getElementById('app');
var CAMINHO_DA_CAIXA = 'imagens/caixa-sorteio.gif';
var db = null, bancoPronto = false, bancoComErro = false;
var estado = {
  view: 'home',
  count: 4,
  names: [],
  title: '',
  code: '',
  room: null,
  draws: {},
  me: null,
  stage: 'pick',
  err: '',
  busy: false,
  budget: '',
  date: '',
  rules: [],
  adminPin: '',
  wishes: {},
  adm: false,
  conf: -1
};
var ouvintes = [];
// troca os caracteres perigosos, pra ninguém colocar código no nome
function escapar(texto) {
  return String(texto == null ? '' : texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
// data que a sala expira
function validadeDaSala() {
  return (estado.room && estado.room.expireAt) ? estado.room.expireAt : null;
}
// mostra a data de expiração em dia/mês e hora
function formatarExpiracao(validade) {
  return new Date(validade.toMillis()).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  });
}
// sorteia o código da sala (8 caracteres)
function gerarCodigo() {
  var letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var sorteados = crypto.getRandomValues(new Uint32Array(8));
  var codigo = '';
  for (var i = 0; i < sorteados.length; i++) codigo += letras[sorteados[i] % letras.length];
  return codigo;
}
// deixa só letra e número no código
function limparCodigo(texto) {
  return String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}
// guarda um resumo do pin, não o pin de verdade
async function hashearPin(codigo, escopo, pin) {
  var bytes = new TextEncoder().encode(codigo + ':' + escopo + ':' + pin);
  var resumo = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(resumo)).map(function(b) {
    return b.toString(16).padStart(2, '0');
  }).join('');
}
// confere o pin digitado
async function pinConfere(guardado, codigo, escopo, digitado) {
  if (!guardado) return false;
  if (/^[0-9a-f]{64}$/.test(guardado)) return guardado === await hashearPin(codigo, escopo, digitado);
  return guardado === digitado;
}
// limpa tudo da sala atual
function sairDaSala() {
  ouvintes.forEach(function(u) {
    try {
      u();
    } catch (e) {}
  });
  ouvintes = [];
  estado.room = null;
  estado.draws = {};
  estado.me = null;
  estado.stage = 'pick';
  estado.wishes = {};
  estado.adm = false;
  estado.conf = -1;
}
// quem ainda está na sala (não foi retirado)
function indicesAtivos(r) {
  var rm = r.removed || [];
  return r.names.map(function(_, i) {
    return i;
  }).filter(function(i) {
    return rm.indexOf(i) < 0;
  });
}
// monta a mensagem de convite pro whatsapp
function linkWhatsApp() {
  var sala = (estado.view === 'room' && estado.room) ? estado.room : null;
  var titulo = sala ? sala.title : estado.title;
  var valor = sala ? sala.budget : (estado.budget ? 'R$ ' + estado.budget : '');
  var data = sala ? sala.date : estado.date;
  var linhas = [
    '🎁 *Amigo Secreto' + (titulo ? ': ' + titulo : '') + '*',
    'Entre e puxe o seu papel:',
    location.origin + location.pathname + '#' + estado.code
  ];
  if (valor) linhas.push('💰 Presente: ' + valor);
  if (data) linhas.push('📅 Troca: ' + formatarData(data));
  linhas.push('Código da sala: *' + estado.code + '*');
  return 'https://wa.me/?text=' + encodeURIComponent(linhas.join('\n'));
}
// monta a lista de quem não pode tirar quem
function montarProibidos(regras) {
  var proibidos = {};
  (regras || []).forEach(function(regra) {
    var par = Array.isArray(regra) ? regra : String(regra).split('-');
    proibidos[par[0] + '-' + par[1]] = true;
    proibidos[par[1] + '-' + par[0]] = true;
  });
  return proibidos;
}
// testa se todo mundo ainda consegue tirar alguém
function existeCombinacao(quemSorteia, alvos, proibidos) {
  var dono = {};
  function tentar(pessoa, visitados) {
    for (var k = 0; k < alvos.length; k++) {
      var alvo = alvos[k];
      if (alvo === pessoa || proibidos[pessoa + '-' + alvo] || visitados[alvo]) continue;
      visitados[alvo] = true;
      if (dono[alvo] === undefined || tentar(dono[alvo], visitados)) {
        dono[alvo] = pessoa;
        return true;
      }
    }
    return false;
  }
  for (var i = 0; i < quemSorteia.length; i++) {
    if (!tentar(quemSorteia[i], {})) return false;
  }
  return true;
}
// número aleatório de 0 até limite-1
function numeroAleatorio(limite) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % limite;
}
// sorteia na hora de puxar o papel
function escolherAlvo(sala, eu) {
  if (sala.assign[eu] >= 0) return null;
  var proibidos = montarProibidos(sala.rules);
  var ativos = indicesAtivos(sala);
  var jaEscolhidos = ativos.filter(function(k) {
    return sala.assign[k] >= 0;
  }).map(function(k) {
    return sala.assign[k];
  });
  var faltamSortear = ativos.filter(function(k) {
    return sala.assign[k] < 0 && k !== eu;
  });
  var restantes = ativos.filter(function(t) {
    return jaEscolhidos.indexOf(t) < 0;
  });
  var opcoes = restantes.filter(function(t) {
    if (t === eu || proibidos[eu + '-' + t]) return false;
    var sobram = restantes.filter(function(x) {
      return x !== t;
    });
    return existeCombinacao(faltamSortear, sobram, proibidos);
  });
  if (!opcoes.length) throw new Error('sem-opcao');
  var novo = sala.assign.slice();
  novo[eu] = opcoes[numeroAleatorio(opcoes.length)];
  return { assign: novo };
}
// primeira letra de cada nome em maiúscula
function formatarNome(texto) {
  var ligacoes = ['de', 'da', 'do', 'das', 'dos', 'e'];
  return texto.replace(/(^|\s)(\S+)/g, function(trecho, espaco, palavra) {
    if (espaco && ligacoes.indexOf(palavra.toLowerCase()) >= 0) return trecho;
    return espaco + palavra.charAt(0).toUpperCase() + palavra.slice(1);
  });
}
function htmlDasRegras() {
  var o = '<option value="">Escolha…</option>';
  estado.names.forEach(function(n, i) {
    if (n && n.trim()) o += '<option value="' + i + '">' + escapar(n) + '</option>';
  });
  var html = '<h2 style="margin-top:16px">Quem não pode tirar quem? (opcional)</h2><p class="hint">Ex.: casal ou irmãos que não querem se tirar.</p><div class="row"><select id="r1">' + o + '</select><select id="r2">' + o + '</select></div><button id="addr" class="sec">Adicionar regra</button>';
  estado.rules.forEach(function(p, k) {
    html += '<div class="orow"><span>' + escapar(estado.names[p[0]] || '?') + ' ↔ ' + escapar(estado.names[p[1]] || '?') + '</span><button class="mini sec" data-rr="' + k + '">Tirar</button></div>';
  });
  return html;
}
function textoDasDicas(r) {
  var t = r.assign[estado.me], n = escapar(r.names[t]), w = estado.wishes['p' + t];
  return w && w.t ? '💡 Dicas de ' + n + ': <b>' + escapar(w.t) + '</b>' : '💡 ' + n + ' ainda não escreveu dicas. Volte mais tarde!';
}
function ouvirDicas(code) {
  return db.collection('rooms/' + code + '/wishes').onSnapshot(function(q) {
    var w = {};
    q.docs.forEach(function(x) {
      w[x.id] = x.data();
    });
    estado.wishes = w;
    var b = porId('wbox');
    if (b && estado.room && estado.stage === 'reveal') b.innerHTML = textoDasDicas(estado.room);
  }, function() {});
}
function htmlDoOrganizador(r, act) {
  if (!estado.adm) return '<p class="hint">Só o organizador usa esta área.</p><input id="ap2" inputmode="numeric" maxlength="4" placeholder="PIN do organizador"><div class="err">' + escapar(estado.err) + '</div><button id="orgin" class="sec">Entrar</button>';
  var html = '<p class="hint">Retire quem desistiu ou libere o PIN de quem esqueceu. Quem já sorteou e for afetado por uma retirada precisa puxar de novo.</p><div class="err">' + escapar(estado.err) + '</div>';
  act.forEach(function(i) {
    var d = !!estado.draws['p' + i];
    html += '<div class="orow"><span>' + escapar(r.names[i]) + '</span><span>' + (d ? '<button class="mini sec" data-lib="' + i + '">Liberar PIN</button>' : '') + '<button class="mini" data-ret="' + i + '">' + (estado.conf === i ? 'Confirmar?' : 'Retirar') + '</button></span></div>';
  });
  html += '<label for="novo" style="margin-top:16px">Adicionar participante</label>';
  html += '<input id="novo" maxlength="30" autocapitalize="words" placeholder="Nome de quem vai entrar" value="' + escapar(estado.novoNome || '') + '">';
  html += '<button id="addp" class="sec">Adicionar</button>';
  return html;
}

function botaoExcluir() {
  return '<button id="delroom" style="background:#e03131;margin-top:16px">' + (estado.conf === -2 ? 'Confirmar: excluir para sempre' : 'Excluir sala') + '</button>';
}
// apaga a sala inteira
async function excluirSala() {
  if (estado.conf !== -2) {
    estado.conf = -2;
    desenhar();
    return;
  }
  var code = estado.code, ids = [];
  try {
    var d = await db.collection('rooms/' + code + '/draws').get();
    d.docs.forEach(function(x) {
      ids.push('rooms/' + code + '/draws/' + x.id);
    });
    var w = await db.collection('rooms/' + code + '/wishes').get();
    w.docs.forEach(function(x) {
      ids.push('rooms/' + code + '/wishes/' + x.id);
    });
    sairDaSala();
    for (var i = 0; i < ids.length; i++) await db.doc(ids[i]).delete();
    await db.doc('rooms/' + code).delete();
    history.replaceState(null, '', location.pathname);
    estado.code = '';
    estado.view = 'home';
    estado.err = 'Sala excluída.';
    desenhar();
  } catch (e) {
    sairDaSala();
    estado.view = 'home';
    estado.err = 'Não consegui excluir tudo. Tente de novo.';
    desenhar();
  }
}

function botaoReiniciar() {
  return '<button id="resetroom" class="sec" style="margin-top:16px">' + (estado.conf === -3 ? 'Confirmar: reiniciar sorteio' : 'Reiniciar sorteio') + '</button>';
}
// zera o sorteio de todo mundo
async function reiniciarSorteio() {
  if (estado.conf !== -3) {
    estado.conf = -3;
    desenhar();
    return;
  }
  var tudoVazio = estado.room.names.map(function() {
    return -1;
  });
  try {
    await db.doc('rooms/' + estado.code).update({assign: tudoVazio});
    var chaves = Object.keys(estado.draws);
    for (var i = 0; i < chaves.length; i++) {
      await db.doc('rooms/' + estado.code + '/draws/' + chaves[i]).delete();
    }
    estado.err = 'Sorteio reiniciado. Todos precisam puxar o papel de novo.';
  } catch (e) {
    estado.err = 'Não consegui reiniciar.';
  }
  estado.conf = -1;
  desenhar();
}
function formatarData(d) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : escapar(d);
}
function irParaInicio() {
  sairDaSala();
  history.replaceState(null, '', location.pathname);
  estado.code = '';
  irPara('home');
}

function adicionarRegra() {
  var a = porId('r1').value, b = porId('r2').value;
  if (a === '' || b === '' || a === b) {
    estado.err = 'Escolha duas pessoas diferentes.';
    desenhar();
    return;
  }
  estado.rules.push([+a, +b]);
  estado.err = '';
  desenhar();
}
// confere o pin do organizador
async function entrarComoOrganizador() {
  var digitado = (porId('ap2').value || '').trim();
  var certo = estado.room && await pinConfere(estado.room.adm, estado.code, 'adm', digitado);
  if (certo) {
    estado.adm = true;
    estado.err = '';
  } else {
    estado.err = 'PIN do organizador incorreto.';
  }
  desenhar();
}

async function liberarPin(i) {
  try {
    await db.doc('rooms/' + estado.code + '/draws/p' + i).delete();
    estado.err = '';
  } catch (e) {
    estado.err = 'Não consegui liberar.';
  }
  desenhar();
}

async function salvarDicas() {
  var v = (porId('mw').value || '').trim();
  try {
    await db.doc('rooms/' + estado.code + '/wishes/p' + estado.me).set({t: v, expireAt: validadeDaSala()});
    porId('savew').textContent = 'Salvo ✔';
  } catch (e) {}
}
// organizador adiciona gente na sala
async function adicionarParticipante() {
  var sala = estado.room;
  var nome = formatarNome((porId('novo').value || '').trim());
  if (!nome) {
    estado.err = 'Digite o nome de quem vai entrar.';
    desenhar();
    return;
  }
  var jaExiste = sala.names.some(function(n) {
    return n.toLowerCase() === nome.toLowerCase();
  });
  if (jaExiste) {
    estado.err = 'Já existe alguém com esse nome. Use sobrenome ou apelido.';
    desenhar();
    return;
  }
  var ativos = indicesAtivos(sala);
  if (ativos.length >= 30) {
    estado.err = 'A sala já tem 30 pessoas.';
    desenhar();
    return;
  }
  var novoIndice = sala.names.length;
  var novosNomes = sala.names.concat([nome]);
  var novoAssign = sala.assign.concat([-1]);
  var proibidos = montarProibidos(sala.rules);
  var todos = ativos.concat([novoIndice]);
  var todosPuxamDeNovo = false;
  function daParaTerminar() {
    var faltam = todos.filter(function(k) {
      return novoAssign[k] < 0;
    });
    var livres = todos.filter(function(t) {
      return todos.every(function(k) {
        return novoAssign[k] !== t;
      });
    });
    return existeCombinacao(faltam, livres, proibidos);
  }
  if (!daParaTerminar()) {
    if (estado.novoNome !== nome) {
      estado.novoNome = nome;
      estado.err = 'Todos já sortearam, então ninguém poderia tirar ' + nome + '. Para incluir, todos precisam puxar o papel de novo. Toque em Adicionar outra vez para confirmar.';
      desenhar();
      return;
    }
    todosPuxamDeNovo = true;
    novoAssign = novoAssign.map(function() {
      return -1;
    });
    if (!daParaTerminar()) {
      estado.err = 'Com as regras atuais não dá para incluir essa pessoa.';
      estado.novoNome = '';
      desenhar();
      return;
    }
  }
  try {
    if (todosPuxamDeNovo) {
      var chaves = Object.keys(estado.draws);
      for (var q = 0; q < chaves.length; q++) {
        await db.doc('rooms/' + estado.code + '/draws/' + chaves[q]).delete();
      }
    }
    await db.doc('rooms/' + estado.code).update({names: novosNomes, assign: novoAssign});
    estado.novoNome = '';
    estado.err = nome + ' entrou na sala.' + (todosPuxamDeNovo ? ' Todos precisam puxar o papel de novo.' : '');
  } catch (e) {
    estado.err = 'Não consegui adicionar. Tente de novo.';
  }
  desenhar();
}
// organizador tira alguém da sala
async function retirarParticipante(i) {
  if (estado.conf !== i) {
    estado.conf = i;
    desenhar();
    return;
  }
  var sala = estado.room;
  var ativos = indicesAtivos(sala);
  if (ativos.length <= 2) {
    estado.err = 'É preciso ficar pelo menos 2 pessoas.';
    estado.conf = -1;
    desenhar();
    return;
  }
  var removidos = (sala.removed || []).concat([i]);
  var ficam = ativos.filter(function(k) {
    return k !== i;
  });
  var proibidos = montarProibidos(sala.rules);
  var novoAssign = sala.assign.slice();
  var voltamAPuxar = [];
  novoAssign[i] = -1;
  ficam.forEach(function(k) {
    var alvo = sala.assign[k];
    if (alvo >= 0 && ficam.indexOf(alvo) < 0) {
      novoAssign[k] = -1;
      voltamAPuxar.push(k);
    }
  });
  var faltam = ficam.filter(function(k) {
    return novoAssign[k] < 0;
  });
  var livres = ficam.filter(function(t) {
    return ficam.every(function(k) {
      return novoAssign[k] !== t;
    });
  });
  if (!existeCombinacao(faltam, livres, proibidos)) {
    ficam.forEach(function(k) {
      if (novoAssign[k] >= 0) voltamAPuxar.push(k);
      novoAssign[k] = -1;
    });
  }
  try {
    for (var q = 0; q < voltamAPuxar.length; q++) {
      await db.doc('rooms/' + estado.code + '/draws/p' + voltamAPuxar[q]).delete();
    }
    if (estado.draws['p' + i]) await db.doc('rooms/' + estado.code + '/draws/p' + i).delete();
    await db.doc('rooms/' + estado.code).update({assign: novoAssign, removed: removidos});
    estado.err = '';
  } catch (e) {
    estado.err = 'Erro ao retirar.';
  }
  estado.conf = -1;
  desenhar();
}

function irPara(v) {
  estado.view = v;
  estado.err = '';
  desenhar();
}

function cabecalho() {
  var c = estado.stamped ? '' : ' pop';
  estado.stamped = true;
  return '<div class="markw" role="link" tabindex="0" title="Voltar ao início"><h1 class="mark' + c + '">Secretou</h1></div>';
}
// monta a tela de acordo com o estado
function desenhar() {
  var html = '';
  if (estado.view === 'home') {
    html = cabecalho() + '<p class="sub">Sorteio online: cada um puxa o seu papelzinho no próprio celular.</p>' + '<div class="card"><h2>Criar um sorteio</h2><p class="hint">Você define quantas pessoas e os nomes. Depois compartilha o código da sala.</p><button id="new">Criar nova sala</button></div>' + '<div class="card"><h2>Entrar numa sala</h2><label for="cd">Código da sala</label><input id="cd" maxlength="8" placeholder="Ex.: K7M2Q9XH" autocapitalize="characters" value="' + escapar(estado.code) + '"><div class="err" id="er">' + escapar(estado.err) + '</div><button id="join" class="sec">Entrar</button></div>';
    html += blocoInstalar();
    if (!bancoPronto && !bancoComErro) html += '<p class="hint" style="text-align:center">Conectando…</p>';
    if (bancoComErro) html += '<p class="hint" style="text-align:center">Não foi possível conectar ao armazenamento. Verifique sua internet e tente de novo.</p>';
  } else if (estado.view === 'count') {
    html = cabecalho() + '<div class="card"><h2>Quantas pessoas vão participar?</h2><label for="n">Número de integrantes (3 a 30)</label><input id="n" type="number" min="3" max="30" inputmode="numeric" value="' + estado.count + '"><label for="t">Nome do grupo (opcional)</label><input id="t" maxlength="40" placeholder="Ex.: Natal da família" value="' + escapar(estado.title) + '"><label for="bg">Valor do presente (opcional)</label><div class="money"><span>R$</span><input id="bg" inputmode="decimal" maxlength="8" placeholder="50" value="' + escapar(estado.budget) + '"></div><label for="dt">Data da troca (opcional)</label><input id="dt" type="date" value="' + escapar(estado.date) + '"><label for="ap">PIN do organizador (4 números)</label><input id="ap" inputmode="numeric" maxlength="4" placeholder="Para retirar pessoas e liberar PINs" value="' + escapar(estado.adminPin) + '"><div class="err" id="er">' + escapar(estado.err) + '</div><button id="next">Continuar</button><button id="back" class="sec">Voltar</button></div>';
  } else if (estado.view === 'names') {
    html = cabecalho() + '<div class="card names"><h2>Nome de cada integrante</h2>';
    for (var i = 0; i < estado.count; i++) html += '<input data-i="' + i + '" maxlength="30" autocapitalize="words" placeholder="Integrante ' + (i + 1) + '" value="' + escapar(estado.names[i] || '') + '">';
    html += htmlDasRegras() + '<div class="err" id="er">' + escapar(estado.err) + '</div><button id="make"' + (estado.busy ? ' disabled' : '') + '>' + (estado.busy ? 'Criando…' : 'Criar sala') + '</button><button id="back" class="sec">Voltar</button></div>';
  } else if (estado.view === 'created') {
    var link = location.href.split('#')[0] + '#' + estado.code;
    html = cabecalho() + '<div class="card"><h2>Sala criada! 🎉</h2><p class="hint">Passe este código para os participantes. Cada um entra, escolhe o próprio nome e puxa o papel.</p><div class="code">' + estado.code + '</div><button id="copy" class="sec">Copiar código</button><a class="btn" target="_blank" rel="noopener" href="' + linkWhatsApp() + '">Enviar pelo WhatsApp</a><button id="enter">Entrar na sala</button></div>';
  } else if (estado.view === 'room') {
    html = htmlDaSala();
  }
  tela.innerHTML = html;
  ligarEventos();
}

function htmlDaSala() {
  var r = estado.room;
  if (!r) return cabecalho() + '<div class="card"><p class="hint">Carregando sala…</p></div>';
  var html = '<div class="top"><a class="link" id="exit">← Sair para tela inicial</a><span class="tag">Sala ' + escapar(estado.code) + '</span></div><h1 style="font-size:22px">' + escapar(r.title || 'Amigo Secreto') + '</h1>';
  if (r.budget || r.date) html += '<div class="card info">' + (r.budget ? '💰 Presente: <b>' + escapar(r.budget) + '</b>' : '') + (r.budget && r.date ? '<br>' : '') + (r.date ? '📅 Troca: <b>' + formatarData(r.date) + '</b>' : '') + '</div>';
  if (r.expireAt) html += '<p class="hint" style="text-align:center;color:#c9d0e4">Esta sala expira em ' + formatarExpiracao(r.expireAt) + '.</p>';
  var act = indicesAtivos(r);
  var done = Object.keys(estado.draws).length;
  if (estado.stage === 'pick') {
    html += '<div class="card"><h2>Quem é você?</h2><p class="hint">Toque no seu nome. Sorteados: ' + done + ' de ' + act.length + '.</p><div class="people">';
    act.forEach(function(i) {
      var n = r.names[i];
      var d = !!estado.draws['p' + i];
      html += '<button class="person' + (d ? ' done' : '') + '" data-p="' + i + '"><span>' + escapar(n) + '</span><span class="tag' + (d ? ' ok' : '') + '">' + (d ? 'já sorteou' : 'aguardando') + '</span></button>';
    });
    html += '</div><p class="hint" style="margin-top:12px">Se você já sorteou e quer rever, toque no seu nome e digite seu PIN.</p></div><a class="btn" target="_blank" rel="noopener" href="' + linkWhatsApp() + '">Convidar pelo WhatsApp</a><div class="card" style="margin-top:14px"><h2>Organizador</h2>' + htmlDoOrganizador(r, act) + (estado.adm ? botaoReiniciar() + botaoExcluir() : '') + '</div>';
  } else if (estado.stage === 'draw') {
    html += '<div class="card" style="text-align:center"><h2>Olá, ' + escapar(r.names[estado.me]) + '!</h2><p class="hint">Crie um PIN de 4 números para poder rever seu sorteado depois. Só você precisa saber.</p><input id="pin" inputmode="numeric" maxlength="4" placeholder="PIN (4 números)" style="text-align:center"><textarea id="wish" maxlength="120" rows="2" placeholder="Dicas de presente para quem te tirar (opcional)" style="margin-top:8px"></textarea><div class="err" id="er">' + escapar(estado.err) + '</div>' + '<img id="box" class="gbox" alt="Caixa de presente" src="' + CAMINHO_DA_CAIXA + '"><button id="pull"' + (estado.busy ? ' disabled' : '') + '>Puxar um papel</button><button id="back2" class="sec">Voltar</button></div>';
  } else if (estado.stage === 'reveal') {
    html += '<div class="card"><div class="reveal">Seu amigo secreto é<b>' + escapar(r.names[r.assign[estado.me]]) + '</b></div><div id="wbox" class="info" style="margin-top:12px">' + textoDasDicas(r) + '</div><label for="mw">Minhas dicas de presente</label><input id="mw" maxlength="120" value="' + escapar((estado.wishes['p' + estado.me] || {}).t || '') + '"><button id="savew" class="sec">Salvar minhas dicas</button><p class="hint" style="text-align:center;margin-top:12px">Guarde o segredo! 🤫 Quando sair desta tela, só dá para rever com seu PIN.</p><button id="back2" class="sec">Concluir</button></div>';
  } else if (estado.stage === 'pin') {
    html += '<div class="card"><h2>Rever, ' + escapar(r.names[estado.me]) + '</h2><label for="pin">Seu PIN</label><input id="pin" inputmode="numeric" maxlength="4" placeholder="4 números"><div class="err" id="er">' + escapar(estado.err) + '</div><button id="seepin">Ver meu sorteado</button><button id="back2" class="sec">Voltar</button></div>';
  }
  return html;
}

function porId(id) {
  return document.getElementById(id);
}

function aoClicar(id, fn) {
  var e = porId(id);
  if (e) e.onclick = fn;
}
// liga os botões e campos às funções
function ligarEventos() {
  aoClicar('new', function() {
    estado.count = 4;
    estado.names = [];
    estado.rules = [];
    estado.budget = '';
    estado.date = '';
    estado.adminPin = '';
    irPara('count');
  });
  aoClicar('back', function() {
    irPara(estado.view === 'names' ? 'count' : 'home');
  });
  aoClicar('join', function() {
    var c = limparCodigo(porId('cd').value);
    estado.code = c;
    if (c.length < 4) {
      estado.err = 'Digite o código da sala.';
      desenhar();
      return;
    }
    entrarNaSala(c);
  });
  aoClicar('next', function() {
    var n = parseInt(porId('n').value, 10);
    estado.title = porId('t').value.trim();
    estado.budget = porId('bg').value.trim();
    estado.date = porId('dt').value.trim();
    estado.adminPin = porId('ap').value.trim();
    if (!(n >= 3 && n <= 30)) {
      estado.err = 'Escolha entre 3 e 30 pessoas.';
      desenhar();
      return;
    }
    if (!/^\d{4}$/.test(estado.adminPin)) {
      estado.err = 'Crie um PIN de organizador com 4 números.';
      desenhar();
      return;
    }
    estado.count = n;
    estado.err = '';
    irPara('names');
  });
  aoClicar('make', criarSala);
  aoClicar('copy', function() {
    var t = estado.code;
    if (navigator.clipboard) navigator.clipboard.writeText(t).catch (function() {});
    this.textContent = 'Copiado! ✔';
  });
  aoClicar('enter', function() {
    entrarNaSala(estado.code);
  });
  aoClicar('exit', function() {
    sairDaSala();
    history.replaceState(null, '', location.pathname);
    irPara('home');
  });
  aoClicar('back2', function() {
    estado.stage = 'pick';
    estado.me = null;
    estado.err = '';
    desenhar();
  });
  aoClicar('pull', puxarPapel);
  aoClicar('resetroom', reiniciarSorteio);
  aoClicar('addp', adicionarParticipante);
  aoClicar('instalar', instalarAplicativo);
  var mk = tela.querySelector('.markw');
  if (mk) {
    mk.onclick = irParaInicio;
    mk.onkeydown = function(e) {
      if (e.key === 'Enter') irParaInicio();
    }
  }
  var bgi = porId('bg');
  if (bgi) bgi.oninput = function() {
    this.value = this.value.replace(/[^\d,]/g, '').replace(/,(?=.*,)/g, '');
  };
  aoClicar('delroom', excluirSala);
  aoClicar('back3', function() {
    estado.stage = 'pick';
    estado.me = null;
    estado.err = '';
    desenhar();
  });
  aoClicar('seepin', verComPin);
  aoClicar('addr', adicionarRegra);
  aoClicar('orgin', entrarComoOrganizador);
  aoClicar('savew', salvarDicas);
  tela.querySelectorAll('[data-lib]').forEach(function(b) {
    b.onclick = function() {
      liberarPin(+b.dataset.lib);
    }
  });
  tela.querySelectorAll('[data-ret]').forEach(function(b) {
    b.onclick = function() {
      retirarParticipante(+b.dataset.ret);
    }
  });
  tela.querySelectorAll('[data-rr]').forEach(function(b) {
    b.onclick = function() {
      estado.rules.splice(+b.dataset.rr, 1);
      desenhar();
    }
  });
  var inputs = tela.querySelectorAll('.names input');
  inputs.forEach(function(i) {
    i.oninput = function() {
      var posicao = i.selectionStart;
      var formatado = formatarNome(i.value);
      if (formatado !== i.value) {
        i.value = formatado;
        i.setSelectionRange(posicao, posicao);
      }
      estado.names[+i.dataset.i] = i.value;
    }
  });
  tela.querySelectorAll('.person').forEach(function(b) {
    b.onclick = function() {
      var i = +b.dataset.p;
      estado.me = i;
      estado.err = '';
      estado.stage = estado.draws['p' + i] ? 'pin' : 'draw';
      desenhar();
    }
  });
}
// cria a sala no banco
async function criarSala() {
  var names = [];
  for (var i = 0; i < estado.count; i++) names.push(formatarNome((estado.names[i] || '').trim()));
  if (names.some(function(n) {
    return !n;
  })) {
    estado.err = 'Preencha o nome de todos.';
    desenhar();
    return;
  }
  var minusculos = names.map(function(n) {
    return n.toLowerCase();
  });
  if (new Set(minusculos).size !== minusculos.length) {
    estado.err = 'Há nomes repetidos. Use sobrenome ou apelido para diferenciar.';
    desenhar();
    return;
  }
  if (!db) {
    estado.err = 'Sem conexão com o banco de dados. Tente de novo em instantes.';
    desenhar();
    return;
  }
  var todos = names.map(function(_, i) {
    return i;
  });
  if (!existeCombinacao(todos, todos, montarProibidos(estado.rules))) {
    estado.err = 'Com essas regras não é possível sortear. Tire alguma regra.';
    desenhar();
    return;
  }
  estado.busy = true;
  estado.err = '';
  desenhar();
  try {
    var code = gerarCodigo();
    await db.doc('rooms/' + code).set({
      title: estado.title,
      names: names,
      assign: names.map(function() {
        return -1;
      }),
      rules: estado.rules.map(function(p) {
        return p[0] + '-' + p[1];
      }),
      budget: (estado.budget ? 'R$ ' + estado.budget : ''),
      date: estado.date,
      adm: await hashearPin(code, 'adm', estado.adminPin),
      removed: [],
      created: Date.now(),
      expireAt: db.expiraEm(Date.now() + HORAS_DE_VIDA * 60 * 60 * 1000)
    });
    estado.code = code;
    estado.busy = false;
    irPara('created');
  } catch (e) {
    estado.busy = false;
    estado.err = 'Não consegui criar a sala. Tente de novo.';
    desenhar();
  }
}
// entra na sala pelo código
function entrarNaSala(code) {
  if (!db) {
    estado.err = 'Sem conexão ainda. Aguarde um instante e tente de novo.';
    desenhar();
    return;
  }
  sairDaSala();
  estado.code = code;
  estado.view = 'room';
  estado.stage = 'pick';
  estado.room = null;
  desenhar();
  var t = setTimeout(function() {
    if (!estado.room) {
      estado.view = 'home';
      estado.err = 'Sala não encontrada. Confira o código.';
      desenhar();
    }
  }, 10000);
  ouvintes.push(db.doc('rooms/' + code).onSnapshot(function(s) {
    if (!s.exists) {
      if (s.metadata && s.metadata.fromCache) return;
      clearTimeout(t);
      sairDaSala();
      estado.view = 'home';
      estado.err = 'Sala não encontrada. Confira o código.';
      desenhar();
      return;
    }
    var dados = s.data();
    if (dados.expireAt && dados.expireAt.toMillis() < Date.now()) {
      clearTimeout(t);
      sairDaSala();
      estado.view = 'home';
      estado.err = 'Essa sala expirou (elas duram 72 horas) e não está mais disponível.';
      desenhar();
      return;
    }
    clearTimeout(t);
    estado.room = dados;
    history.replaceState(null, '', '#' + code);
    if ((estado.stage === 'pick' && !(document.activeElement && document.activeElement.tagName === 'INPUT')) || !tela.querySelector('input')) desenhar();
  }, function() {
    clearTimeout(t);
    estado.view = 'home';
    estado.err = 'Erro ao abrir a sala.';
    desenhar();
  }));
  ouvintes.push(ouvirDicas(code));
  ouvintes.push(db.collection('rooms/' + code + '/draws').onSnapshot(function(q) {
    var d = {};
    q.docs.forEach(function(x) {
      d[x.id] = x.data();
    });
    estado.draws = d;
    if (estado.view === 'room' && estado.stage === 'pick' && !(document.activeElement && document.activeElement.tagName === 'INPUT')) desenhar();
  }, function() {}));
}
// quando a pessoa toca em puxar um papel
function puxarPapel() {
  var dicas = ((porId('wish') && porId('wish').value) || '').trim();
  var pin = (porId('pin').value || '').trim();
  if (!/^\d{4}$/.test(pin)) {
    estado.err = 'O PIN precisa ter 4 números.';
    desenhar();
    return;
  }
  if (estado.busy) return;
  estado.busy = true;
  var box = porId('box');
  if (box) box.classList.add('shake');
  porId('pull').disabled = true;
  var me = estado.me, code = estado.code;
  setTimeout(async function() {
    try {
      var ref = db.doc('rooms/' + code + '/draws/p' + me);
      var jaSorteou = await ref.get();
      if (jaSorteou.exists) {
        estado.busy = false;
        estado.stage = 'pick';
        estado.err = '';
        desenhar();
        return;
      }
      var novos = await db.transacao('rooms/' + code, function(sala) {
        return escolherAlvo(sala, me);
      });
      if (novos) estado.room.assign = novos.assign;
      await ref.set({pin: await hashearPin(code, 'p' + me, pin), at: Date.now(), expireAt: validadeDaSala()});
      if (dicas) await db.doc('rooms/' + code + '/wishes/p' + me).set({t: dicas, expireAt: validadeDaSala()});
      estado.busy = false;
      estado.stage = 'reveal';
      desenhar();
    } catch (e) {
      estado.busy = false;
      estado.err = e.message === 'sem-opcao' ? 'Não sobrou nenhum papel possível para você. Peça ao organizador para reiniciar o sorteio.' : 'Não deu certo. Tente de novo.';
      desenhar();
    }
  }, 1400);
}
// mostra o resultado de novo se o pin estiver certo
async function verComPin() {
  var digitado = (porId('pin').value || '').trim();
  var guardado = estado.draws['p' + estado.me];
  var certo = guardado && await pinConfere(guardado.pin, estado.code, 'p' + estado.me, digitado);
  if (certo) {
    estado.err = '';
    estado.stage = 'reveal';
  } else {
    estado.err = 'PIN incorreto.';
  }
  desenhar();
}
// liga no banco e abre a sala se tiver código na url
function conectar() {
  var t = setTimeout(function() {
    if (!bancoPronto) {
      bancoComErro = true;
      if (estado.view === 'home') desenhar();
    }
  }, 10000);
  var pegarBanco = function() {
    return Promise.resolve(bancoFirebase);
  };
  pegarBanco().then(function(d) {
    clearTimeout(t);
    if (!d) {
      bancoComErro = true;
      desenhar();
      return;
    }
    db = d;
    bancoPronto = true;
    bancoComErro = false;
    var codigoDaUrl = limparCodigo((location.hash || '').replace('#', ''));
    if (codigoDaUrl.length >= 4 && codigoDaUrl.length <= 8) entrarNaSala(codigoDaUrl);
    else if (estado.view === 'home') desenhar();
  }).catch (function() {
    bancoComErro = true;
    desenhar();
  });
}
var eventoInstalar = null;

function jaEstaInstalado() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
// cartão de instalar o app
function blocoInstalar() {
  if (jaEstaInstalado()) return '';
  if (eventoInstalar) {
    return '<div class="card"><h2>Use como aplicativo</h2><p class="hint">Instale o Secretou no seu celular e abra pelo ícone, em tela cheia.</p><button id="instalar">Instalar aplicativo</button></div>';
  }
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    return '<div class="card"><h2>Use como aplicativo</h2><p class="hint install-dica">No iPhone: toque em Compartilhar (o quadrado com a seta) e depois em "Adicionar à Tela de Início".</p></div>';
  }
  return '';
}

async function instalarAplicativo() {
  if (!eventoInstalar) return;
  eventoInstalar.prompt();
  await eventoInstalar.userChoice;
  eventoInstalar = null;
  desenhar();
}
window.addEventListener('beforeinstallprompt', function(e) {
  e.preventDefault();
  eventoInstalar = e;
  if (estado.view === 'home') desenhar();
});
window.addEventListener('appinstalled', function() {
  eventoInstalar = null;
  if (estado.view === 'home') desenhar();
});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('sw.js');
  });
}

desenhar();
conectar();
(function() {
  var s = document.getElementById('splash');
  if (!s) return;
  var done = false;
  function end() {
    if (done) return;
    done = true;
    document.body.classList.add('go');
    s.classList.add('out');
    setTimeout(function() {
      s.remove();
    }, 650);
  }
  s.onclick = end;
  setTimeout(end, 3000);
})();
