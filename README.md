# Secretouu 🎁

Sorteio de amigo secreto online, com salas, PIN, regras de sorteio, dicas de presentes e convite pelo WhatsApp. Aplicação instalável (PWA) feita com HTML, CSS, JavaScript e Firebase.

## Como executar

Sirva a pasta [Secretouuu/secretou](Secretouuu/secretou/) com Live Server ou outro servidor HTTP. Consulte a [documentação completa](Secretouuu/secretou/README.md) para configurar o Firebase e a expiração dos dados.

## Testes

Com Node.js 22 instalado:

```sh
node --test Secretouuu/secretou/tests/sorteio.test.mjs
```

Os testes verificam o algoritmo de sorteio, sem conectar ao Firebase. A configuração atual usa um PIN na interface; isso não equivale a autenticação individual no servidor. A segurança das salas depende das regras do Firestore; não use para dados sensíveis.
