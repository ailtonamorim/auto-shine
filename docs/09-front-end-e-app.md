# 09 — Front-end e app de celular

## Site (`public/`)

HTML, CSS e JavaScript puro, sem framework nem etapa de build. O servidor entrega os arquivos como estão.

### Páginas

| Página | Perfil | Conteúdo |
| --- | --- | --- |
| `index.html` | Público | Início com busca (abre `servicos.html?q=...`) |
| `servicos.html` | Público | Lista de lojas com busca, categorias, filtro de preço e ordenação |
| `mapa.html` | Público | Mapa das lojas e "Traçar rota" |
| `perfil.html?shopId=` | Público | Perfil da loja |
| `avaliacoes.html` | Público | Avaliações da loja e nova avaliação |
| `login.html`, `cadastro.html` | Público | Login e cadastro (cliente e parceiro) |
| `agendamento.html` | Cliente | Escolha de serviço, data, horário e pagamento |
| `meus-agendamentos.html` | Cliente | Status, alteração, cancelamento, código de retirada, avaliação |
| `favoritos.html` | Cliente | Lojas favoritas |
| `perfil-usuario.html` | Cliente | Dados, foto, senha e endereços |
| `cadastro-dono.html` | Parceiro | Cadastro com CNPJ e loja |
| `perfil-dono.html` | Parceiro | Painel: loja, serviços, agenda, agendamentos, notificações, denúncias |
| `admin.html` | Admin | Painel administrativo |
| `verificar-email.html`, `reset-senha.html` | Público | Links recebidos por e-mail |
| `termos.html`, `privacidade.html` | Público | Textos legais |

### Scripts (`public/assets/js/`)

| Arquivo | Papel |
| --- | --- |
| `app.js` | Concentra quase todo o JavaScript do site (~8.400 linhas): chamadas à API, telas de cliente, parceiro e admin. **Não leia inteiro**: procure a função pelo nome e leia só o trecho |
| `perfil-dono.js`, `perfil-usuario.js` | Partes específicas dos painéis |
| `menu-perfil.js` | Menu do usuário no topo |
| `tema.js` | Tema claro/escuro, salvo no `localStorage` |
| `politica-senha.js` | Regra de senha, compartilhada com o servidor |
| `verificar-email.js`, `index.js` | Páginas específicas |

Dividir `app.js` em módulos por página é uma pendência conhecida.

### Estilos (`public/assets/css/`)

- `tokens.css` define as cores, espaçamentos e fontes como variáveis CSS para os temas claro e escuro. Use os tokens em vez de cores fixas.
- `styles.css` (base), `painel.css` (admin), `perfil-dono.css`, `perfil-usuario.css`, `index.css`, `integracao.css`.

### Convenções

- O token fica guardado no navegador e vai em `Authorization: Bearer` nas chamadas; o cookie HttpOnly só libera a abertura das páginas protegidas.
- Mensagens ao usuário passam pelo componente de popups, que escapa HTML (coberto por `tests/popups.test.js`).
- Imagens enviadas vão primeiro para `POST /api/uploads/imagem`, que devolve a URL a salvar.

## App de celular (`app/`)

App do **cliente** em Expo SDK 57, React Native 0.86 e TypeScript. Usa a mesma API do site.

```bash
cd app
npm install
npx expo start
```

Por padrão aponta para o servidor publicado; defina `EXPO_PUBLIC_API_URL` para usar outro (ex.: o IP da sua máquina na rede local).

### Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `src/api/` | `client.ts` (fetch com token) e um módulo por recurso: `auth`, `lojas`, `agendamentos`, `favoritos` |
| `src/context/AuthContext.tsx` | Sessão do usuário, guardada no AsyncStorage |
| `src/navigation/` | `RootNavigator` escolhe entre o fluxo logado (`AppNavigator`) e o de login (`AuthNavigator`) |
| `src/screens/auth/` | `LoginScreen`, `CadastroScreen` |
| `src/screens/client/` | `HomeScreen`, `MapaScreen`, `PerfilLojaScreen`, `AgendamentoScreen`, `AgendamentosScreen`, `PerfilScreen` |
| `src/components/ui/` | Componentes visuais (`LojaCard`) |
| `src/types/`, `src/utils/`, `src/constants/` | Tipos, utilitários e `API_URL` |

### Navegação

Abas: **Início**, **Mapa**, **Agendamentos** e **Perfil**. Por cima delas, as telas de perfil da loja e agendamento; login e cadastro abrem como modal.

### Funcionalidades

Login e cadastro, lista de lojas com busca, mapa com GPS (`expo-location`, `react-native-maps`) e rota, perfil da loja com favorito, agendamento com forma de pagamento e lista de agendamentos com cancelamento e avaliação.

O token expira em `SESSION_MAX_MINUTES` e a cada reinício do servidor. Hoje `client.ts` só transforma a resposta de erro em exceção com a mensagem da API; não há tratamento central de 401 que leve o usuário de volta ao login.
