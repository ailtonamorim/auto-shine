/*
 * Sessão por aba.
 * Cada aba guarda o próprio login no sessionStorage. Assim, entrar como parceiro
 * numa aba não troca nem apaga a conta de cliente aberta em outra aba.
 * O localStorage guarda só o último login, para uma aba nova já abrir logada
 * com ele. Uma aba nova recebe apenas um perfil: o do último login.
 */
(function () {
  const CHAVES_POR_PAPEL = {
    client: ["autoshine:current-user", "autoshine:token"],
    partner: ["autoshine:dono-token"],
    admin: ["autoshine:admin-token"],
  };
  const PAPEL_DA_CHAVE = {};
  Object.entries(CHAVES_POR_PAPEL).forEach(([papel, chaves]) => chaves.forEach((c) => { PAPEL_DA_CHAVE[c] = papel; }));
  const ABA_INICIADA = "autoshine:aba-iniciada";
  const ULTIMO_PAPEL = "autoshine:ultimo-papel";

  // Quando o servidor reinicia, todo login anterior perde a validade. O servidor
  // marca a página com o id da inicialização (cookie autoshine_inicio); um token
  // salvo com outro id é apagado aqui, antes de qualquer tela mostrar a conta.
  const TOKEN_DO_PAPEL = { client: "autoshine:token", partner: "autoshine:dono-token", admin: "autoshine:admin-token" };
  function inicializacaoDoToken(token) {
    try {
      const parte = String(token).replace(/^"|"$/g, "").split(".")[1];
      const json = atob(parte.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(parte.length / 4) * 4, "="));
      return JSON.parse(json).boot || null;
    } catch {
      return null;
    }
  }
  try {
    const cookie = document.cookie.split("; ").find((c) => c.startsWith("autoshine_inicio="));
    const inicioAtual = cookie ? decodeURIComponent(cookie.split("=")[1]) : null;
    if (inicioAtual) {
      [localStorage, sessionStorage].forEach((armazem) => {
        Object.entries(CHAVES_POR_PAPEL).forEach(([papel, chaves]) => {
          const token = armazem.getItem(TOKEN_DO_PAPEL[papel]);
          const valido = token && inicializacaoDoToken(token) === inicioAtual;
          const temDados = chaves.some((c) => armazem.getItem(c) !== null);
          if (temDados && !valido) {
            chaves.forEach((c) => armazem.removeItem(c));
            if (armazem === localStorage && localStorage.getItem(ULTIMO_PAPEL) === papel) localStorage.removeItem(ULTIMO_PAPEL);
          }
        });
      });
    }
  } catch {}

  try {
    if (!sessionStorage.getItem(ABA_INICIADA)) {
      const salvo = localStorage.getItem(ULTIMO_PAPEL);
      // Antes desta versão só existia um perfil por navegador: usa o que estiver salvo.
      const papel = CHAVES_POR_PAPEL[salvo]
        ? salvo
        : Object.keys(CHAVES_POR_PAPEL).find((p) => CHAVES_POR_PAPEL[p].some((c) => localStorage.getItem(c)));
      (CHAVES_POR_PAPEL[papel] || []).forEach((c) => {
        const valor = localStorage.getItem(c);
        if (valor !== null) sessionStorage.setItem(c, valor);
      });
      sessionStorage.setItem(ABA_INICIADA, "1");
    }
  } catch {}

  window.AutoShineSessao = {
    /** Lê o login desta aba. */
    get(chave) {
      try { return sessionStorage.getItem(chave); } catch { return null; }
    },
    /** Login feito nesta aba: vale para ela e para as próximas abas abertas. */
    set(chave, valor) {
      try {
        sessionStorage.setItem(chave, valor);
        localStorage.setItem(chave, valor);
        if (PAPEL_DA_CHAVE[chave]) localStorage.setItem(ULTIMO_PAPEL, PAPEL_DA_CHAVE[chave]);
      } catch {}
    },
    /** Esta aba deixa de usar o perfil (ex.: entrou com outro); as outras abas não mudam. */
    sairDaAba(chave) {
      try { sessionStorage.removeItem(chave); } catch {}
    },
    /** Logout: encerra o perfil nesta aba e não o leva para abas novas. */
    encerrar(chave) {
      try {
        const daAba = sessionStorage.getItem(chave);
        sessionStorage.removeItem(chave);
        // Só tira das próximas abas se o último login salvo for desta mesma conta:
        // o logout de um cliente não apaga o login de outro cliente feito em outra aba.
        if (daAba === null || localStorage.getItem(chave) !== daAba) return;
        localStorage.removeItem(chave);
        if (localStorage.getItem(ULTIMO_PAPEL) === PAPEL_DA_CHAVE[chave]) localStorage.removeItem(ULTIMO_PAPEL);
      } catch {}
    },
  };

  // Logout da mesma conta em outra aba apaga o cookie que libera as páginas. Ao voltar
  // para esta aba (que continua logada), o cookie é renovado com o token dela.
  let ultimaRenovacao = 0;
  function renovarCookieDaAba() {
    if (Date.now() - ultimaRenovacao < 2000) return;
    ultimaRenovacao = Date.now();
    const pares = [["autoshine:token", "/api/auth/sessao"], ["autoshine:dono-token", "/api/auth/sessao-parceiro"]];
    pares.forEach(([chave, rota]) => {
      const token = window.AutoShineSessao.get(chave);
      if (!token) return;
      fetch(rota, { method: "POST", credentials: "same-origin", headers: { Authorization: `Bearer ${String(token).replace(/^"|"$/g, "")}` } }).catch(() => {});
    });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") renovarCookieDaAba();
  });
  window.addEventListener("focus", renovarCookieDaAba);
})();

/* Menu de conta do colega, integrado à navegação atual de cliente e parceiro. */
(function () {
  window.createUserProfileMenu = function (user, onLogout) {
    const menu = document.createElement("div");
    menu.className = "user-menu";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "user-menu-button";
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", "Abrir menu da minha conta");
    const label = document.createElement("span");
    label.className = "user-menu-label";
    label.textContent = `Olá, ${user?.nome || user?.name || "Usuário"}`;
    button.append(label);
    const panel = document.createElement("div");
    panel.className = "user-menu-panel";
    panel.hidden = true;
    for (const [title, href] of [["Meu Perfil", "perfil-usuario.html"], ["Meus Agendamentos", "meus-agendamentos.html"], ["Favoritos", "favoritos.html"]]) {
      const link = document.createElement("a");
      link.className = "user-menu-item";
      link.href = href;
      link.textContent = title;
      if (location.pathname.endsWith(href)) link.setAttribute("aria-current", "page");
      panel.append(link);
    }
    const logout = document.createElement("button");
    logout.type = "button";
    logout.className = "user-menu-item user-menu-logout";
    logout.textContent = "Sair";
    logout.addEventListener("click", onLogout);
    panel.append(logout);
    button.addEventListener("click", () => {
      if (panel.hidden && !menu.closest(".main-nav")) {
        const nav = menu.closest(".topbar")?.querySelector(".main-nav.is-open");
        const toggle = nav?.parentElement.querySelector(".nav-toggle");
        if (toggle) toggle.click();
      }
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded", String(!panel.hidden));
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        panel.hidden = true;
        button.setAttribute("aria-expanded", "false");
        button.focus();
      }
    });
    menu.addEventListener("focusout", (event) => {
      if (!menu.contains(event.relatedTarget)) {
        panel.hidden = true;
        button.setAttribute("aria-expanded", "false");
      }
    });
    menu.append(button, panel);
    return menu;
  };
  document.addEventListener("click", (event) => {
    document.querySelectorAll(".user-menu").forEach((menu) => {
      if (!menu.contains(event.target)) {
        menu.querySelector(".user-menu-panel").hidden = true;
        menu.querySelector(".user-menu-button").setAttribute("aria-expanded", "false");
      }
    });
  });
  // A home possui JS próprio: acrescenta a conta sem carregar a lógica de Serviços.
  document.addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector(".navbar");
    if (!header) return;
    let user = null;
    let token = null;
    let partner = null;
    let adminToken = null;
    try {
      user = JSON.parse(window.AutoShineSessao.get("autoshine:current-user") || "null");
      token = window.AutoShineSessao.get("autoshine:token");
      const partnerToken = window.AutoShineSessao.get("autoshine:dono-token");
      const savedAdminToken = window.AutoShineSessao.get("autoshine:admin-token");
      if (partnerToken) {
        try {
          const payload = JSON.parse(atob(partnerToken.split(".")[1]));
          if ((payload.role === "partner" && payload.donoId) || (!payload.role && payload.donoId)) partner = payload;
        } catch {}
      }
      if (savedAdminToken) {
        try {
          const payload = JSON.parse(atob(savedAdminToken.split(".")[1]));
          if ((payload.role === "admin" && payload.adminRole) || (!payload.role && payload.adminRole)) adminToken = savedAdminToken;
        } catch {}
      }
    } catch {}
    const clientToken = (() => {
      if (!token) return false;
      try {
        const payload = JSON.parse(atob(token.split(".")[1]));
        return (payload.role === "client" && payload.id) || (!payload.role && payload.id && !payload.donoId && !payload.adminRole);
      } catch {
        return false;
      }
    })();
    const client = !partner && !adminToken && user && clientToken;
    header.querySelectorAll('a[href*="perfil-dono.html"], a[href*="cadastro-dono.html"]').forEach((link) => {
      link.hidden = !partner;
    });
    header.querySelectorAll('a[href*="admin.html"]').forEach((link) => {
      link.hidden = !adminToken;
    });
    header.querySelectorAll('a[href*="perfil-usuario.html"], a[href*="meus-agendamentos.html"], a[href*="favoritos.html"]').forEach((link) => {
      link.hidden = !client;
    });
    const access = header.querySelector(".btn-acessar");
    if (access) access.hidden = Boolean(client || partner || adminToken);
    if (client) {
      const menu = window.createUserProfileMenu(user, () => {
        // Sai só esta conta: as outras abas (mesmo de outro cliente) continuam logadas.
        let conta = null;
        try { conta = JSON.parse(atob(String(window.AutoShineSessao.get("autoshine:token") || "").split(".")[1])).id || null; } catch {}
        window.AutoShineSessao.encerrar("autoshine:current-user");
        window.AutoShineSessao.encerrar("autoshine:token");
        location.href = `/auth/logout${conta ? `?conta=${encodeURIComponent(conta)}` : ""}`;
      });
      if (access) access.insertAdjacentElement("afterend", menu);
      else header.append(menu);
    }
    if (partner) {
      const link = document.createElement("a");
      link.href = "cadastro-dono.html";
      link.textContent = "Painel do parceiro";
      header.querySelector(".nav-links")?.append(link);
    }
  });
})();
