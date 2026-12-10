export function indicesAtivos(r) {
  var rm = r.removed || [];
  return r.names.map(function(_, i) {
    return i;
  }).filter(function(i) {
    return rm.indexOf(i) < 0;
  });
}
// monta a lista de quem não pode tirar quem
export function montarProibidos(regras) {
  var proibidos = {};
  (regras || []).forEach(function(regra) {
    var par = Array.isArray(regra) ? regra : String(regra).split('-');
    proibidos[par[0] + '-' + par[1]] = true;
    proibidos[par[1] + '-' + par[0]] = true;
  });
  return proibidos;
}
// testa se todo mundo ainda consegue tirar alguém
export function existeCombinacao(quemSorteia, alvos, proibidos) {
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
  if (!Number.isInteger(limite) || limite < 1 || limite > 2 ** 32) throw new RangeError('limite inválido');
  var max = Math.floor(2 ** 32 / limite) * limite;
  var valor;
  do { valor = crypto.getRandomValues(new Uint32Array(1))[0]; } while (valor >= max);
  return valor % limite;
}
// sorteia na hora de puxar o papel
export function escolherAlvo(sala, eu) {
  if (!sala || !indicesAtivos(sala).includes(eu)) throw new Error('sem-opcao');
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
