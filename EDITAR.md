# Como editar o site

Todo o texto do site está em **`dados.js`**. Para corrigir uma etapa, um número ou uma fonte, mexa só nesse arquivo. O visual (`estilo.css`) e o comportamento (`app.js`) não precisam ser tocados.

## Jeito mais fácil: pelo próprio GitHub

1. Abra o repositório no GitHub e clique em `dados.js`.
2. Clique no lápis (**Edit this file**).
3. Faça a mudança e clique em **Commit changes**.
4. O Vercel publica a nova versão sozinho em cerca de 1 minuto. É só recarregar o site.

Cuidado com aspas e vírgulas: cada texto fica entre aspas simples (`'...'`) e cada campo termina com vírgula. Se o texto tiver aspas simples dentro, use as curvas (’) ou escreva `\'`.

## Rodada de respostas

No começo de `dados.js` está:

```js
window.RODADA = 'equipe';
```

- **`'equipe'`**: versão de validação interna. Aparece o selo “Rascunho · validação da equipe” no topo, e o seletor de quem está lendo ganha a opção “Equipe CITi”.
- **`'cliente'`**: versão final para o Alex. O selo some, e as respostas ficam separadas das da equipe.

Na tela de respostas (`/#respostas`) dá para escolher a rodada que você quer ver.

## O que cada campo de uma etapa faz

```js
{id: 'e04', b: 1, h: 24.5, hora: 'noite até ~1h30', quem: 'Vendedores', status: 'prob', dores: ['D2', 'D7'],
  titulo: 'Os vendedores repassam os pedidos no grupo',
  texto: 'Cada vendedor repassa...',
  numeros: [['16–19%', 'dos pedidos feitos depois da 0h...'], ['~9%', 'antes da meia-noite']],
  nota: 'Texto do quadro amarelo de versões diferentes',
  detalhe: 'Linha extra em cinza, abaixo dos números',
  efeito: 'Texto do quadro pontilhado de efeito colateral',
  passa: 'Etiqueta que aparece entre esta etapa e a próxima',
  fontes: ['EP', 'PP'], terceiros: true},
```

| Campo | Para que serve |
| --- | --- |
| `id` | Identificador da etapa. **Não mude depois que houver respostas**, porque é por ele que as respostas se ligam à etapa. Para uma etapa nova, use um id que ainda não exista (ex.: `e24`). |
| `b` | Bloco: 1 pedidos, 2 CEASA, 3 galpão, 4 entrega. |
| `h` | Hora no relógio: 15 = 15h, 24 = meia-noite, 27 = 3h, 30 = 6h, 36 = meio-dia do dia seguinte. |
| `hora`, `quem` | O que aparece no topo do cartão. |
| `status` | `'ok'` funciona (verde), `'prob'` problema (vermelho), `'contra'` versões diferentes (amarelo). |
| `dores` | Lista das dores, de D1 a D8. Os nomes ficam em `DORES`, no mesmo arquivo. |
| `numeros` | Caixas de número: `['valor', 'legenda']`. Pode tirar o campo se não houver número. |
| `nota`, `detalhe`, `efeito`, `passa` | Opcionais. Se não houver, apague a linha. |
| `fontes` | Siglas das fontes, definidas em `FONTES` no topo do arquivo. Para uma fonte nova, acrescente lá (tipo `'fala'` para entrevista, `'dado'` para planilha). |
| `terceiros: true` | Mostra o aviso de que quem faz a etapa não foi entrevistado. |

A ordem das etapas no site é a ordem em que aparecem no arquivo.

Uma etapa de decisão (o losango azul) tem `tipo: 'decisao'`, `titulo`, `sim` e `nao`.

## Outras partes do site

- **Blocos**: `BLOCOS` (título, faixa de horário, quem participa e resumo).
- **Por onde o dinheiro escapa**: `VAZAMENTOS` (texto e etapa a que o item leva).
- **Gráficos**: `FAIXAS`. Os números vêm da planilha de pedidos de 19/10 a 14/11.
- **Quanto custa por mês** (R$ 62 mil, 234 mil e 57 mil): estão em `app.js`, na função `montarAchado`.
- **Itens a confirmar**: estão guardados em `A_CONFIRMAR`, no fim de `dados.js`, e não aparecem no site.

## Testar antes de publicar (opcional)

Abra `index.html` direto no navegador. O site funciona em modo prévia: as respostas ficam só no seu navegador, e um aviso no canto diz isso.
