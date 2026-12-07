# 01 — Visão geral

O AutoShine é um marketplace de lava-jatos e estética automotiva. Ele liga três perfis:

| Perfil | Quem é | Como entra |
| --- | --- | --- |
| **Cliente** | Dono do carro que quer lavar ou cuidar do veículo | Site (`login.html`) ou app de celular; e-mail e senha ou Google |
| **Parceiro** | Dono do lava-jato | Site (`cadastro-dono.html` / `perfil-dono.html`); login e senha, cadastro com CNPJ |
| **Admin** | Equipe da plataforma | `admin.html`; login e senha definidos nas variáveis `ADMIN_LOGIN` e `ADMIN_SENHA` |

## O que cada perfil faz

### Cliente

- Busca lojas por nome, bairro ou serviço, filtra por categoria e preço e ordena por relevância, menor preço, melhor avaliação ou distância.
- Vê as lojas no mapa e traça rota pelo Google Maps.
- Abre o perfil da loja: serviços, preços, duração, horários, formas de pagamento, fotos e avaliações.
- Agenda um horário livre, escolhe a forma de pagamento (paga na loja), altera, reagenda ou cancela dentro do prazo.
- Recebe o **código de retirada** quando a loja confirma e o mostra ao buscar o carro.
- Avalia a loja depois do atendimento finalizado (uma avaliação por loja).
- Favorita lojas, gerencia dados pessoais, foto e endereços.
- Denuncia uma loja ou uma avaliação.

### Parceiro

- Cadastra-se com CNPJ (validado na BrasilAPI) e cadastra a loja com endereço geolocalizado. A loja só aparece ao público depois de aprovada pelo admin.
- Gerencia serviços (preço, duração, o que inclui, etapas, produtos, garantia), fotos, formas de pagamento e política de cancelamento.
- Configura a agenda: dias de funcionamento, horários, horário de fechamento, bloqueios e quantos carros atende ao mesmo tempo.
- Confirma, altera, cancela (com motivo) e finaliza agendamentos digitando o código de retirada do cliente.
- Recebe notificações no painel e por e-mail; responde denúncias com texto e anexos.

### Admin

- Dashboard com indicadores por período (hoje, 7 dias, 30 dias ou intervalo de até 366 dias), gráficos diários e rankings.
- Fila de pendências: lojas aguardando aprovação, denúncias abertas e agendamentos antigos sem resposta.
- Aprova, edita, bloqueia ou inativa lojas (30 dias); bloqueia, suspende (30 dias) ou exclui clientes e parceiros.
- Modera avaliações e julga denúncias (procedente bloqueia a loja; rejeitada encerra).
- Acompanha a saúde operacional de cada loja.
- Consulta a trilha de auditoria (somente leitura).

## Jornada principal

```mermaid
sequenceDiagram
    participant C as Cliente
    participant S as Sistema
    participant P as Parceiro
    C->>S: Escolhe loja, serviço e horário livre
    S->>P: Notificação + e-mail "nova solicitação"
    P->>S: Confirma o agendamento
    S->>C: E-mail + código de retirada (só o cliente vê)
    C->>P: Leva o carro e, na retirada, mostra o código
    P->>S: Digita o código → agendamento finalizado
    C->>S: Avalia a loja
```

Se o parceiro não confirmar até o horário marcado, o pedido **expira** sozinho e os dois lados são avisados.

## Integrações externas

| Serviço | Uso | Obrigatório? |
| --- | --- | --- |
| PostgreSQL | Banco de dados | Sim |
| Google OAuth 2.0 | Login do cliente com Google | Não |
| Brevo (SMTP) ou Gmail | E-mails de confirmação, senha e agendamento | Não (os avisos ficam na fila) |
| Cloudinary | Armazenamento de fotos | Não (usa `public/assets/uploads`) |
| Sightengine | Moderação de imagens | Não (fica só a validação de formato) |
| BrasilAPI | Consulta de CNPJ | Usado no cadastro do parceiro |
| SERPRO | Consulta de CPF | Não (sem ele, só valida os dígitos) |
| Nominatim / OpenStreetMap e Photon | Endereço ↔ coordenadas | Usado no cadastro da loja |
| BrasilAPI (CEP) | Preenchimento de endereço pelo CEP | Usado nos formulários |

## O que ainda não existe

- Pagamento online: o cliente paga na loja e os valores do dashboard são estimativas.
- Notificações push e WhatsApp (só e-mail e avisos no painel).
- App de celular para o parceiro (o app cobre só o cliente).
- Domínio próprio e remetente de e-mail do projeto.
