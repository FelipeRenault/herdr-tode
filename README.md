# Herdr + tode

Um layout para o [Herdr](https://herdr.dev) (o app de desktop) em que cada Space tem, ao lado dos
agentes, um editor de verdade: o [tode](https://github.com/zenbu-labs/terminal-code) (VS Code
desenhado dentro de um terminal).

Este repositório guarda o layout, todos os mods de que ele depende e um instalador, para que um
Herdr recém-instalado fique igual ao original.

![O tode ao lado dos agentes](preview.png)

## O que você vê

- **Coluna da esquerda**, fixa: Spaces, Projects, Agents e Tasks/Notes, um sobre o outro.
- **Área de trabalho**: o cartão do tode à esquerda e o cartão dos agentes à direita.
  - Sem tode aberto no Space, os agentes ocupam toda a largura.
  - Com os dois, dividem o espaço.
  - Se o último agente do Space fechar com o tode aberto, o tode ocupa toda a largura.
- **Rodapé do cartão dos agentes**: uso de tokens e limites do Claude Code.
- Barra de título, painel inferior (Problems, Terminal, Ports) e barra de status vêm do layout
  `herdr-vscode`, que serviu de base.

O tode abre na pasta do Space. Um Ctrl+clique num caminho de arquivo em qualquer terminal abre o
arquivo no tode daquele Space, já na linha e coluna do link.

| Só agentes | Só o tode |
|---|---|
| ![Space sem tode](docs/agents-only.png) | ![Space só com o tode](docs/tode-only.png) |

As imagens vêm do ambiente de demonstração descrito [mais abaixo](#ambiente-de-demonstração):
projetos e agentes de exemplo, nenhum dado real.

## Instalar num Herdr recém-instalado

1. Instale o Herdr e abra-o uma vez, para que ele crie `~/.config/herdr-app`.
2. Instale o tode:

   ```sh
   curl -fsSL https://tode.sh/install | bash
   ```

3. Clone este repositório e rode o instalador:

   ```sh
   git clone <url-deste-repositório> herdr-tode
   cd herdr-tode
   python3 install.py
   ```

4. No Ubuntu 24.04 ou mais novo, libere o sandbox do tode (uma vez, pede sudo). O instalador
   mostra o comando exato quando ele é necessário:

   ```sh
   bash ~/.local/lib/tode/node_modules/@zenbu-labs/pixel/scripts/apparmor.sh \
     ~/.local/lib/tode/node_modules/@zenbu-labs/pixel/electron/dist/pixel
   ```

Com o Herdr aberto, o instalador já troca para o layout. Para alternar entre layouts, use
`Ctrl+Shift+L`.

### O que o instalador faz

| Item | Destino | Regra |
|---|---|---|
| `mods/*` (22 mods) | `~/.config/herdr-app/mods/` | substitui, com cópia do que havia |
| `layouts/herdr-tode.*` | `~/.config/herdr-app/layouts/` | substitui, com cópia |
| `themes/*` | `~/.config/herdr-app/themes/` | substitui, com cópia |
| `keys.json` | `~/.config/herdr-app/keys.json` | substitui, com cópia (ver `--keys`) |
| `settings.json` | `~/.config/herdr-app/settings.json` | só se não existir |
| `external/config/*` | `~/.config/` | só o que não existir |
| `external/state/*` | `~/.local/state/` | só o que não existir |
| `statusLine` do Claude Code | `~/.claude/settings.json` | só se não houver outro |

As cópias do que foi substituído ficam em `~/.local/state/herdr-tode/backups/<data-hora>/`.
Rodar de novo não muda nada.

Opções:

- `--keys merge`: mantém o seu `keys.json` e só acrescenta os atalhos que faltam.
- `--keys skip`: não mexe no `keys.json`.
- `--home <pasta>`: outra pasta do Herdr (padrão: `$HERDR_APP_HOME` ou `~/.config/herdr-app`).
- `--dry-run`: mostra o que mudaria, sem gravar.
- `--no-check`, `--no-switch`: pula a checagem dos mods e a troca de layout.

### O que fica por sua conta

- **Programas**: Herdr, tode, Claude Code (as abas novas e os projetos abrem `claude`),
  `python3`, `wl-clipboard` e `gio`. O instalador avisa o que faltar.
- **Anotações e tarefas**: ficam em `~/.herdr-notes/data.json` e não fazem parte do repositório.
- **Lista de projetos**: `~/.config/herdr/plugins/config/barnuri.project-manager/projects.json`.
  O modelo lista toda subpasta de `~/Projects`.

## Como usar

| Ação | Como |
|---|---|
| Abrir o tode no Space | botão à esquerda da barra de abas, `Ctrl+Shift+E` ou `Ctrl+P` |
| Abrir um arquivo na linha | `Ctrl+clique` no caminho, em qualquer terminal |
| Fechar o tode do Space | `×` no topo do cartão (sem confirmar) ou `Ctrl+Q` dentro dele (confirma) |
| Novo agente | `Ctrl+T` |
| Fechar a aba do editor ou o agente | `Ctrl+W`, conforme quem tem o teclado |
| Reabrir a última aba fechada | `Ctrl+Shift+T` |
| Painel inferior | `` Ctrl+` `` (ou `Ctrl+J`, fora de um terminal) |
| Esconder a coluna da esquerda | `Ctrl+Shift+B` |

Com o tode em foco, estas teclas vão para ele em vez do Herdr: `Ctrl+P`, `Ctrl+Shift+E`,
`Ctrl+Shift+G`, `Ctrl+Shift+O`, `Ctrl+\`, `Ctrl+Shift+K`, `Ctrl+PageUp/PageDown`, `Alt+↑/↓`,
`Alt+←/→` e `F2`. Para a paleta de comandos do VS Code, use `F1`.

## Detalhes que valem saber

- **Atalhos dentro do tode.** O Herdr traduz `Ctrl+←/→` e `Ctrl+Backspace` para o que os shells
  esperam, em todos os terminais. Para que funcionem no editor, o mod acrescenta quatro atalhos
  ao VS Code do tode a cada abertura (`mods/tode/keybindings.py`). Efeito colateral: no tode
  aberto fora do Herdr, `Ctrl+W` apaga a palavra e quem fecha a aba é `Ctrl+F4`.
- **`Ctrl+Shift+F`** dentro do tode abre a busca de terminal do Herdr, não a busca do VS Code.
- **Troca de Space.** O Herdr devolve um terminal ao tamanho padrão enquanto ele não está na
  tela; ao voltar para um Space com tode, ele leva cerca de um segundo para redesenhar.
- **Aberturas em fila.** O tode não identifica suas janelas, então o mod abre uma de cada vez e
  descobre qual é a de cada Space pela ordem em que aparecem.
- **Arquivos abertos pela busca da barra de título e pelo painel Problems** ainda usam o
  visualizador do `herdr-vscode`, numa aba do Herdr.
- **Só Spaces deste computador.** O tode não abre em Spaces de outras máquinas.

## Manter o repositório em dia

Depois de mudar algo em `~/.config/herdr-app`, traga a mudança para cá e revise antes de
commitar:

```sh
python3 tools/export.py
git diff --stat
```

O exportador copia o layout, os mods, os temas, o `keys.json` e o `settings.json`. Os arquivos de
`external/` ficam fora da pasta do Herdr e são mantidos à mão; para atualizá-los:

```sh
cp ~/.config/herdr/plugins/config/barnuri.project-manager/projects.json external/config/herdr/plugins/config/barnuri.project-manager/
cp ~/.config/herdr/plugins/config/barnuri.auto-update/config.json external/config/herdr/plugins/config/barnuri.auto-update/
cp ~/.config/herdr-vscode/settings.json external/config/herdr-vscode/
cp ~/.local/state/herdr-folders/state.json external/state/herdr-folders/
```

O `settings.json` do herdr-vscode guarda, entre outras coisas, se o painel inferior começa
fechado (`panel.visible`).

## Ambiente de demonstração

`tools/demo.sh` abre um segundo Herdr, separado do seu: outra pasta HOME, outra sessão do
herdr-core e os projetos de exemplo de `demo/`. Serve para testar o instalador num Herdr zerado e
para refazer os screenshots.

```sh
tools/demo.sh start      # cria a HOME de exemplo e abre a janela (Herdr recém-instalado)
tools/demo.sh install    # roda o install.py dentro dela
tools/demo.sh settle     # dispensa as boas-vindas do Herdr, tira o som e amplia a janela
tools/demo.sh scene      # abre os Spaces, os agentes de exemplo e o tode
tools/demo.sh run herdr-app shot docs/tode-and-agents.png
tools/demo.sh stop       # fecha a janela e encerra só o que a demonstração iniciou
```

Os "agentes" são um script (`demo/bin/demo-agent`) que imprime uma conversa fixa e informa um
status ao Herdr. A pasta usada é `$HERDR_TODE_DEMO` (padrão: `/tmp/herdr-tode-demo`). O tode da
demonstração usa a instalação real, mas com dados próprios.

## Testes

```sh
sh tests/run.sh
```

Roda as regras do mod `tode` e o handler de links (Node) e o instalador contra uma pasta HOME
descartável (Python). O instalador também foi exercitado num Herdr recém-criado pelo ambiente de
demonstração: todos os mods carregam e o layout abre sem erros.

## Versões em que foi montado

Herdr 0.1.21, herdr-core 0.1.23, tode 0.4.7, Ubuntu 24.04. Os mods do Herdr são código que roda
dentro do app e podem precisar de ajuste em versões futuras: `herdr-app check <pasta do mod>` diz
o que quebrou.

## Licença e créditos

O que foi escrito para este repositório está sob a licença MIT ([LICENSE](LICENSE)): o layout, os
mods `tode`, `claude-resume` e `claude-alerts`, o instalador, as ferramentas, os testes e o
ambiente de demonstração.

Os mods `herdr-vscode-*`, `claude-status` e `herdr-notes` são de terceiros, incluídos aqui já
adaptados, e continuam sob as licenças deles. Origem, versão e o que foi alterado estão em
[CREDITS.md](CREDITS.md); as licenças, em [`licenses/`](licenses/). `RECIPE.md` descreve o layout
no formato que o Herdr usa para compartilhar layouts.
