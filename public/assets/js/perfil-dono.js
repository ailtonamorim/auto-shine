// Perfil do parceiro: dados da conta, vitrine das lojas (somente leitura) e preferências.
// A edição de lojas e serviços acontece só no painel (cadastro-dono.html).
async function initOwnerProfilePage() {
  if (!getDonoToken()) {
    window.location.href = "cadastro.html?perfil=empresa&mode=login&next=perfil-dono.html";
    return;
  }

  // Abas antigas do perfil continuam funcionando em links salvos.
  const legacyTabs = { "perfil-loja": "lojas", servicos: "lojas" };

  const state = {
    dono: null,
    lojas: [],
  };

  const accountForm = document.getElementById("owner-account-form");
  const shopsList = document.getElementById("owner-shops-list");
  const themeToggle = document.getElementById("owner-theme-toggle");

  if (!accountForm || !shopsList) return;

  const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

  function setButtonState(button, loading, loadingText) {
    if (!button) return;
    button.disabled = loading;
    if (loading) {
      button.dataset.originalText = button.textContent;
      button.textContent = loadingText;
    } else if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }

  function cssUrl(value) {
    return String(value || "").replace(/[\\'"()]/g, "");
  }

  function initials(value) {
    const text = String(value || "").trim();
    if (!text) return "P";
    return text.split(/\s+/).slice(0, 2).map((item) => item[0]?.toUpperCase() || "").join("") || "P";
  }

  function editShopUrl(loja) {
    return `cadastro-dono.html?editar=${encodeURIComponent(String(loja.id))}#estabelecimento`;
  }

  function shopStatus(loja) {
    if (loja.bloqueado) return { label: "Bloqueado pelo administrador", className: "is-pending" };
    if (loja.statusAprovacao === "pendente") return { label: "Aguardando aprovação", className: "is-pending" };
    return { label: "Publicado no marketplace", className: "is-active" };
  }

  function updateOwnerSummary() {
    const dono = state.dono || getDonoFromToken() || {};
    const avatar = document.getElementById("owner-profile-avatar");
    const name = document.getElementById("owner-profile-name");
    const login = document.getElementById("owner-profile-login");
    const shopCount = document.getElementById("owner-profile-shop-count");
    const serviceCount = document.getElementById("owner-profile-service-count");
    const totalServices = state.lojas.reduce((sum, loja) => sum + (Array.isArray(loja.servicos) ? loja.servicos.length : 0), 0);

    if (avatar) avatar.textContent = initials(dono.nome || dono.login);
    if (name) name.textContent = dono.nome || "Parceiro";
    if (login) login.textContent = dono.login ? `@${dono.login}` : "Parceiro";
    if (shopCount) shopCount.textContent = String(state.lojas.length);
    if (serviceCount) serviceCount.textContent = String(totalServices);
  }

  function fillAccountForm() {
    const dono = state.dono || {};
    document.getElementById("owner-account-name").value = dono.nome || "";
    document.getElementById("owner-account-login").value = dono.login || "";
    document.getElementById("owner-account-email").value = dono.email || "";
    document.getElementById("owner-account-cnpj").value = dono.cnpj || "";
  }

  function switchTab(name) {
    const target = legacyTabs[name] || name;
    if (!Array.from(document.querySelectorAll("[data-owner-panel]")).some((panel) => panel.dataset.ownerPanel === target)) return;
    document.querySelectorAll("[data-owner-tab]").forEach((tab) => {
      tab.classList.toggle("is-active", tab.dataset.ownerTab === target);
    });
    document.querySelectorAll("[data-owner-panel]").forEach((panel) => {
      panel.classList.toggle("is-active", panel.dataset.ownerPanel === target);
    });
  }

  function renderServices(servicos) {
    if (!servicos.length) {
      return '<p class="owner-showcase-empty">Nenhum serviço cadastrado ainda.</p>';
    }
    return `<ul class="owner-showcase-services">${servicos.map((servico) => `
      <li>
        <div>
          <strong>${escapeHtml(servico.nome || "Serviço")}</strong>
          <span>${escapeHtml(servico.duracao || "Duração não informada")}</span>
        </div>
        <b>${escapeHtml(money.format(Number(servico.preco) || 0))}</b>
      </li>`).join("")}
    </ul>`;
  }

  function renderShops() {
    if (!state.lojas.length) {
      shopsList.innerHTML = '<div class="owner-empty-state"><strong>Nenhuma loja publicada.</strong><p>Cadastre sua primeira estética automotiva no painel do parceiro.</p><a class="btn btn-primary" href="cadastro-dono.html#estabelecimento">Cadastrar loja</a></div>';
      return;
    }

    shopsList.innerHTML = state.lojas.map((loja) => {
      const servicos = Array.isArray(loja.servicos) ? loja.servicos : [];
      const status = shopStatus(loja);
      const image = cssUrl(loja.capaUrl || loja.fotoUrl || "");
      const payments = parseTextList(loja.formasPagamento || "").join(", ");
      const policy = String(loja.politicaCancelamento || "").trim();
      return `
        <article class="owner-showcase-card">
          <div class="owner-showcase-media${image ? "" : " is-empty"}"${image ? ` style="background-image:url('${escapeHtml(image)}')"` : ""}>
            <span class="owner-showcase-status ${status.className}">${escapeHtml(status.label)}</span>
          </div>
          <div class="owner-showcase-body">
            <div class="owner-showcase-head">
              <div>
                <span class="profile-user-kicker">${escapeHtml(loja.categoria || "serviços gerais")}</span>
                <h3>${escapeHtml(loja.nome || "Loja")}</h3>
                <p class="owner-shop-meta">${escapeHtml(loja.endereco || "Endereço não informado")}</p>
              </div>
              <a class="btn btn-primary" href="${escapeHtml(editShopUrl(loja))}">Editar no painel</a>
            </div>
            ${loja.descricao ? `<p class="owner-showcase-description">${escapeHtml(loja.descricao)}</p>` : ""}
            <dl class="owner-showcase-facts">
              <div><dt>Atendimento</dt><dd>${escapeHtml(formatScheduleSummary(loja.agendaDias, loja.agendaHorarios))}</dd></div>
              <div><dt>Pagamento</dt><dd>${escapeHtml(payments || "Não informado")}</dd></div>
              <div><dt>Cancelamento</dt><dd>${escapeHtml(policy || "Política padrão da plataforma")}</dd></div>
            </dl>
            <div class="owner-showcase-section">
              <h4>Serviços (${servicos.length})</h4>
              ${renderServices(servicos)}
            </div>
          </div>
        </article>
      `;
    }).join("");
  }

  async function loadData() {
    const [ownerRes, shopsRes] = await Promise.all([
      donoFetch("/api/dono/me"),
      donoFetch("/api/lojas/minhas"),
    ]);

    if (ownerRes.status === 401 || shopsRes.status === 401) {
      clearDonoToken();
      window.location.href = "cadastro.html?perfil=empresa&mode=login&next=perfil-dono.html";
      return;
    }

    const ownerData = await ownerRes.json();
    const shopsData = await shopsRes.json();
    if (!ownerRes.ok) throw new Error(ownerData.error || "Não foi possível carregar o parceiro.");
    if (!shopsRes.ok) throw new Error(shopsData.error || "Não foi possível carregar as lojas.");

    state.dono = ownerData.dono || {};
    state.lojas = Array.isArray(shopsData.lojas) ? shopsData.lojas : [];

    updateOwnerSummary();
    fillAccountForm();
    renderShops();
  }

  accountForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = document.getElementById("owner-account-save");
    const payload = {
      nome: document.getElementById("owner-account-name").value.trim(),
      email: document.getElementById("owner-account-email").value.trim(),
      cnpj: document.getElementById("owner-account-cnpj").value.trim(),
    };

    if (payload.nome.length < 2) {
      notify("Informe um nome válido.");
      return;
    }

    setButtonState(button, true, "Salvando...");
    try {
      const res = await donoFetch("/api/dono/me", { method: "PUT", body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Não foi possível salvar o parceiro.");
      if (data.token) setDonoToken(data.token);
      state.dono = { ...state.dono, ...(data.dono || {}) };
      updateOwnerSummary();
      notify(data.message || "Dados salvos com sucesso.", "success");
    } catch (error) {
      notify(error.message || "Erro ao salvar dados.");
    } finally {
      setButtonState(button, false);
    }
  });

  document.getElementById("owner-logout-btn")?.addEventListener("click", async () => {
    try {
      await logoutFromServer("partner");
    } catch (error) {
      notify(error.message || "Não foi possível encerrar a sessão.");
      return;
    }
    clearDonoToken();
    window.location.href = "index.html";
  });

  document.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-owner-tab]");
    if (!tab) return;
    if (tab.tagName === "A") event.preventDefault();
    switchTab(tab.dataset.ownerTab);
    if (tab.tagName === "A") {
      window.history.replaceState(null, "", `#${tab.dataset.ownerTab}`);
    }
  });
  const initialTab = window.location.hash.slice(1);
  if (initialTab) switchTab(initialTab);

  function syncThemeToggle() {
    if (!themeToggle) return;
    const light = document.documentElement.dataset.theme === "light";
    themeToggle.setAttribute("aria-pressed", String(light));
    themeToggle.textContent = light ? "Tema claro ativo" : "Tema escuro ativo";
  }

  themeToggle?.addEventListener("click", () => window.AutoShineTheme.toggle());
  window.addEventListener("autoshine:themechange", syncThemeToggle);

  try {
    await loadData();
    syncThemeToggle();
  } catch (error) {
    notify(error.message || "Não foi possível carregar o perfil do parceiro.");
  }
}
