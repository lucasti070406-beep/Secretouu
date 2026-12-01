# Secretou

Site de amigo secreto online. Uma pessoa cria a sala, passa o código pro pessoal e cada um puxa o seu papel no próprio celular.

## O que ele faz

- cria sala com o nome de cada participante
- sorteio na hora que a pessoa puxa o papel
- cada pessoa cria um PIN pra ver o resultado de novo
- área do organizador: adicionar, tirar, reiniciar e excluir
- regras de quem não pode tirar quem
- dicas de presente, valor e data da troca
- convite pelo WhatsApp
- a sala é apagada depois de 72 horas
- dá pra instalar como aplicativo no celular

## Feito com

HTML, CSS e JavaScript puro. As salas ficam guardadas no Firebase (Firestore). Hospedado na Netlify.

## Pastas

```
index.html            página
estilo.css            visual
app.js                lógica do site
sw.js                 service worker (app instalável)
manifest.webmanifest  dados do app instalável
_headers              cabeçalhos de segurança (só funciona na Netlify)
regras-firestore.txt  regras pra colar no Firebase
imagens/              gifs e imagem de prévia do WhatsApp
icones/               ícones do app
```

## Como rodar no computador

O site usa módulos do JavaScript, então não abre com duplo clique no index.html.

1. Abra a pasta no VS Code
2. Instale a extensão Live Server
3. Botão direito no index.html e "Open with Live Server"

## Usando o seu próprio Firebase

1. Crie um projeto no Firebase e um banco Firestore
2. Cole o conteúdo de `regras-firestore.txt` na aba Regras e publique
3. Registre um app web e troque o `firebaseConfig` no começo do `app.js`
4. Crie uma política TTL no Google Cloud Console (grupos `rooms`, `draws` e `wishes`, campo `expireAt`) pra apagar as salas sozinho

A chave do `firebaseConfig` não é segredo, quem protege os dados são as regras.

## Antes de publicar em outro endereço

- troque o endereço da imagem `og:image` no `index.html` pelo endereço novo do site
- no Google Cloud Console, limite a chave de API ao endereço do site
