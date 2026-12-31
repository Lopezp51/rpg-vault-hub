# TODO — RPG Vault Hub

## Próximas Features

### Livros dos Personagens na Estante de Crônicas (Origem & Contos + Crônica Temática)
- [x] **Duas prateleiras na aba `Crônica`** (seletor no topo: **`Campanhas` | `Personagens`**):
  - **Campanhas:** mantém a Estante de Crônicas coletivas das campanhas (`## Sessão Completa`).
  - **Personagens:** exibe uma estante de **Livros Literários Individuais** dos personagens jogadores (`is_mine: true`), com ordenação colocando o livro fixado em 1º lugar.
- [x] **Formato híbrido (Origem & Contos + Crônica na ótica do Personagem):**
  - **Prólogo & Contos solo:** lê capítulos/contos/cartas individuais de uma subpasta limpa do personagem (ex.: `PCs/<Personagem>/Capitulos/` ou `Contos/`, ou notas marcadas com `type: chapter` / `book: true`), além de suportar um Prólogo/Backstory opcional.
  - **Capítulos da Campanha:** encaderna também os capítulos literários (`## Sessão Completa`) da campanha à qual o personagem pertence, lidos sob o livro temático daquele personagem.
- [x] **Capa temática independente (Estúdio de Capa):**
  - Permite personalizar uma capa literária própria para o Livro do Personagem (`chronicle_grimoire` no frontmatter, sem sobrescrever a capa do Diário de mesa em `grimoire`, herdando o emblema da **Crossandra** na Cassandra, etc.).
- [x] **Fixar padrão & leitura contínua:**
  - Suportar `pinnedChronicleTarget` para fixar tanto uma Crônica de Campanha quanto um Livro de Personagem, com tipografia literária, paginação fluida e datas no formato brasileiro (`DD/MM/YYYY` em `pt-BR`).

### Mochila & Inventário de Personagens (v2 — 3 Colunas Táticas + 3 Camadas)
- [x] **Modal de Mochila v2 (`BackpackModal`):** 3 colunas táticas (`Equipado + Sintonização` | `Contêineres físicos + Filtros + Grade/Lista` | `Cartão de Inspeção Editorial`) com responsividade para split pane e mobile.
- [x] **3 camadas de itens sem duplicação:** `Suplementos/Itens/` (Compêndio Global compartilhado entre campanhas), `Campanhas/.../Itens/` (Relíquias da Campanha com auto-vínculo por `holder`) e `Mochila.md` (itens rápidos/consumíveis + overrides por personagem).
- [x] **Bolsa de Moedas sincronizada (`PL/PO/PP/PC`):** popover de transação com `- / +` por moeda, `+ Saque`, `- Gasto` com troco automático, `Otimizar Troco` e sincronização bidirecional com `Ficha.md`.
- [x] **Pré-pronto para mídia animada:** suporte a imagens estáticas, **GIFs** e loops **`.mp4`/`.webm`** nos cards, soquetes de sintonização e quadro 16:10 do Inspetor.

### Guia de Voz & Estilo Literário por Personagem (`writing_style`)
- [ ] **Perfil de voz no frontmatter (`writing_style` / guia de voz):**
  - Permitir definir um estilo de escrita/voz próprio para cada **Campanha** (narrador coletivo da saga) e para cada **Personagem** (ex.: Breu direto e simples; Dolar analítico e técnico como uma máquina; Cassandra solene e reflexiva).
- [ ] **Reaproveitamento em exportações e geração futura com IA:**
  - Incluir o guia de voz nos pacotes exportados para **NotebookLM** e preparar o terreno para geração assistida de capítulos a partir da mesma sessão em múltiplas vozes (Crônica da Campanha vs. Livro do Personagem).

---

## Manutenção & Higiene (quando desejar)
- [ ] **Limpar pastas de teste antigas no Vault:** `Characters/` (`Character73697.md`) e `D&D Character Sheet/` (resquícios dos plugins desativados `character-sheets` e `automated-dnd-character-sheet`).
- [ ] **Organizar commits separados nos dois repositórios Git:**
  - `rpg-vault-hub` (branch `feat/character-sheets-view` → merge para `develop`): integração `ttrpg-ui-toolkit`, Hero Banner/Compacto + suporte a `.mp4`/`.webm`, centralização de cores em `themes.ts`, correção de persistência de campanha ativa (`fromRestore`), datas `DD/MM/YYYY`, card fixado em 1º na Estante, `setupTabletopLayout` abrindo a ficha ativa na lateral direita e emblema `crossandra`.
  - `RPG-Vault` (branch `main`): ativação de `ttrpg-ui-toolkit`, migração de `Cassandra/Ficha.md`, retratos + banner animado, `accent: "#9e1c20"` na Era de Ouro e `emblem: crossandra`.
