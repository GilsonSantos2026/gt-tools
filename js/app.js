"use strict";

(() => {
  const config = window.GT_CONFIG || {};
  const produtos = window.GT_CATALOGO || [];
  const porSku = new Map(produtos.map((p) => [p.sku, p]));
  const SEM_FOTO = "assets/img/sem-foto.svg";
  const CHAVE = "gttools.carrinho";
  const CHAVE_CLIENTE = "gttools.cliente";

  const $ = (id) => document.getElementById(id);
  const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const textoPreco = (valor) => (valor == null ? "Sob consulta" : moeda.format(valor));
  const normalizar = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const textoEstoque = (p) =>
    p.estoque > 1 ? `${p.estoque} unidades disponíveis` : p.estoque === 1 ? "1 unidade disponível" : "Indisponível";

  /** Cria um elemento. Textos entram sempre como texto, nunca como HTML. */
  function el(tag, atributos = {}, ...filhos) {
    const no = document.createElement(tag);
    for (const [nome, valor] of Object.entries(atributos)) {
      if (nome === "class") no.className = valor;
      else if (nome.startsWith("on")) no.addEventListener(nome.slice(2), valor);
      else if (valor !== false && valor != null) no.setAttribute(nome, valor === true ? "" : valor);
    }
    no.append(...filhos.filter((f) => f != null && f !== ""));
    return no;
  }

  function usarFoto(img, produto) {
    img.onerror = () => {
      img.onerror = null;
      img.src = SEM_FOTO;
    };
    img.src = produto.foto || SEM_FOTO;
  }

  function foto(produto) {
    const img = el("img", { alt: produto.foto ? produto.nome : "Sem foto", loading: "lazy", decoding: "async" });
    usarFoto(img, produto);
    return img;
  }

  /* ---------- armazenamento ---------- */

  function ler(chave) {
    try {
      return localStorage.getItem(chave);
    } catch {
      return null;
    }
  }

  function gravar(chave, valor) {
    try {
      localStorage.setItem(chave, valor);
    } catch {
      /* navegador sem armazenamento: o carrinho vale só nesta visita */
    }
  }

  const limite = (p) => Math.max(p.estoque || 0, 0);

  function carregarCarrinho() {
    const mapa = new Map();
    try {
      for (const [sku, qtd] of Object.entries(JSON.parse(ler(CHAVE) || "{}"))) {
        const p = porSku.get(sku);
        const n = p ? Math.min(Math.floor(qtd), limite(p)) : 0;
        if (n > 0) mapa.set(sku, n);
      }
    } catch {
      /* dado antigo ou corrompido: começa vazio */
    }
    return mapa;
  }

  let carrinho = carregarCarrinho();
  const noCarrinho = (sku) => carrinho.get(sku) || 0;

  function definirQtd(sku, qtd) {
    const p = porSku.get(sku);
    const n = Math.max(0, Math.min(Math.floor(qtd) || 0, limite(p)));
    if (n) carrinho.set(sku, n);
    else carrinho.delete(sku);
    gravar(CHAVE, JSON.stringify(Object.fromEntries(carrinho)));
    atualizarCarrinho();
  }

  /* ---------- catálogo ---------- */

  let categoria = "";
  const botoesCard = new Map();

  const indice = new Map(
    produtos.map((p) => [
      p.sku,
      normalizar(
        [
          p.sku,
          p.sku.replace("-", ""),
          p.sku.replace("-0", "-"), // aceita FT-001, como nas etiquetas das fotos
          p.nome,
          p.descricao,
          p.fabricante,
          p.ref,
          p.categoria,
          ...p.chips,
        ].join(" "),
      ),
    ]),
  );

  function combina(p, termos) {
    return termos.every((termo) => {
      // "6mm" ou "ø6" procuram o diâmetro de corte exato (não casa com 16 mm)
      const medida = termo.match(/^(?:ø(\d+(?:[.,]\d+)?)(?:mm)?|(\d+(?:[.,]\d+)?)mm)$/);
      if (medida) return p.diametro === Number((medida[1] || medida[2]).replace(",", "."));
      return indice.get(p.sku).includes(termo);
    });
  }

  function filtrados() {
    const termos = normalizar($("busca").value)
      .replace(/(\d)\s+mm\b/g, "$1mm")
      .split(/\s+/)
      .filter(Boolean);
    return produtos.filter((p) => (!categoria || p.categoria === categoria) && combina(p, termos));
  }

  function card(p) {
    const botao = el("button", { type: "button", class: "botao", onclick: () => adicionar(p.sku, 1) });
    botoesCard.set(p.sku, botao);
    return el(
      "li",
      { class: "card" },
      el(
        "button",
        { type: "button", class: "card-abrir", "aria-haspopup": "dialog", onclick: () => abrirDetalhe(p) },
        el("span", { class: "card-foto" }, foto(p)),
        el(
          "span",
          { class: "card-texto" },
          el("span", { class: "fabricante" }, p.fabricante),
          el("span", { class: "card-nome" }, p.nome),
          el("span", { class: "sku" }, p.sku),
          el("span", { class: "chips" }, ...p.chips.slice(1).map((c) => el("span", {}, c))),
        ),
      ),
      el("div", { class: "card-rodape" }, el("p", { class: "preco" }, textoPreco(p.preco)), el("p", { class: "estoque" }, textoEstoque(p)), botao),
    );
  }

  function atualizarBotoes() {
    for (const [sku, botao] of botoesCard) {
      const qtd = noCarrinho(sku);
      const max = limite(porSku.get(sku));
      botao.disabled = qtd >= max;
      botao.textContent = !max ? "Indisponível" : qtd >= max ? "Máximo no carrinho" : qtd ? `Adicionar (${qtd} no carrinho)` : "Adicionar ao carrinho";
    }
  }

  function desenharGrade() {
    const lista = filtrados();
    botoesCard.clear();
    $("grade").replaceChildren(...lista.map(card));
    $("resumo").textContent = `${lista.length} ${lista.length === 1 ? "ferramenta" : "ferramentas"}`;
    $("vazio").hidden = lista.length > 0;
    atualizarBotoes();
  }

  function desenharCategorias() {
    const nomes = ["", ...new Set(produtos.map((p) => p.categoria))];
    $("categorias").replaceChildren(
      ...nomes.map((nome) =>
        el(
          "button",
          {
            type: "button",
            "aria-pressed": String(nome === categoria),
            onclick: () => {
              categoria = nome;
              for (const b of $("categorias").children) b.setAttribute("aria-pressed", String(b.dataset.nome === nome));
              desenharGrade();
            },
            "data-nome": nome,
          },
          nome || "Todas",
          el("span", {}, String(nome ? produtos.filter((p) => p.categoria === nome).length : produtos.length)),
        ),
      ),
    );
  }

  let tempoAviso;
  function avisar(texto) {
    $("aviso").textContent = texto;
    clearTimeout(tempoAviso);
    tempoAviso = setTimeout(() => ($("aviso").textContent = ""), 2500);
  }

  function adicionar(sku, qtd) {
    definirQtd(sku, noCarrinho(sku) + qtd);
    avisar(`${sku} adicionado ao carrinho`);
  }

  /* ---------- detalhes ---------- */

  let aberto = null;

  const restante = (p) => limite(p) - noCarrinho(p.sku);

  function ajustarQtdDetalhe(valor) {
    const max = restante(aberto);
    const n = Math.max(max ? 1 : 0, Math.min(Math.floor(valor) || 1, max));
    $("det-qtd").value = n;
    $("det-qtd").max = max;
    $("det-qtd").disabled = !max;
    $("det-menos").disabled = n <= 1;
    $("det-mais").disabled = n >= max;
    $("det-adicionar").disabled = !max;
    $("det-adicionar").textContent = max ? "Adicionar ao carrinho" : "Máximo no carrinho";
  }

  function abrirDetalhe(p) {
    aberto = p;
    usarFoto($("det-img"), p);
    $("det-img").alt = p.foto ? p.nome : "Sem foto";
    if (p.foto) $("det-link").href = p.foto;
    else $("det-link").removeAttribute("href");
    $("det-fabricante").textContent = p.fabricante;
    $("det-nome").textContent = p.nome;
    $("det-sku").textContent = `Código: ${p.sku}`;
    $("det-preco").textContent = textoPreco(p.preco);
    $("det-estoque").textContent = textoEstoque(p);
    $("det-descricao").textContent = p.descricao;
    $("det-obs").textContent = p.observacao;
    const specs = p.ref ? [...p.specs, ["Referência do fabricante", p.ref]] : p.specs;
    $("det-specs").replaceChildren(...specs.map(([r, v]) => el("div", {}, el("dt", {}, r), el("dd", {}, v))));
    ajustarQtdDetalhe(1);
    $("detalhe").showModal();
    $("detalhe").scrollTop = 0;
  }

  /* ---------- carrinho ---------- */

  function resumoPedido() {
    let totalCentavos = 0;
    let semPreco = 0;
    const linhas = [...carrinho].map(([sku, qtd]) => {
      const p = porSku.get(sku);
      const subtotal = p.preco == null ? null : (Math.round(p.preco * 100) * qtd) / 100;
      if (subtotal == null) semPreco += 1;
      else totalCentavos += Math.round(subtotal * 100);
      return { p, qtd, subtotal };
    });
    const unidades = linhas.reduce((soma, l) => soma + l.qtd, 0);
    const temPreco = semPreco < linhas.length;
    const totais = [];
    if (semPreco && temPreco) totais.push(["Subtotal dos itens com preço", moeda.format(totalCentavos / 100)]);
    totais.push(["Total", semPreco ? (temPreco ? "A confirmar" : "Sob consulta") : moeda.format(totalCentavos / 100)]);
    return { linhas, unidades, totais };
  }

  function itemCarrinho({ p, qtd, subtotal }) {
    const passo = (delta, rotulo, sinal, desativado) =>
      el(
        "button",
        {
          type: "button",
          "aria-label": `${rotulo} ${p.sku}`,
          "data-foco": `${p.sku}:${delta}`,
          disabled: desativado,
          onclick: () => definirQtd(p.sku, noCarrinho(p.sku) + delta),
        },
        sinal,
      );
    return el(
      "li",
      { class: "item" },
      foto(p),
      el(
        "div",
        {},
        el("p", { class: "item-nome" }, p.nome),
        el("p", { class: "sku" }, `${p.sku} · ${textoPreco(p.preco)}`),
        el("p", { class: "estoque" }, textoEstoque(p)),
        el(
          "div",
          { class: "item-linha" },
          el(
            "div",
            { class: "quantidade" },
            passo(-1, "Diminuir", "−", qtd <= 1),
            el("output", {}, String(qtd)),
            passo(1, "Aumentar", "+", qtd >= limite(p)),
          ),
          subtotal == null ? null : el("span", { class: "item-subtotal" }, moeda.format(subtotal)),
          el("button", { type: "button", class: "link", "aria-label": `Remover ${p.sku}`, onclick: () => definirQtd(p.sku, 0) }, "Remover"),
        ),
      ),
    );
  }

  function atualizarCarrinho() {
    const { linhas, unidades, totais } = resumoPedido();
    const foco = document.activeElement?.dataset?.foco;
    $("contador").textContent = unidades;
    $("car-vazio").hidden = linhas.length > 0;
    $("car-fechamento").hidden = linhas.length === 0;
    $("car-itens").replaceChildren(...linhas.map(itemCarrinho));
    $("car-totais").replaceChildren(...totais.map(([r, v]) => el("div", {}, el("dt", {}, r), el("dd", {}, v))));
    $("car-mensagem").textContent = "";
    if (foco) document.querySelector(`[data-foco="${foco}"]:not(:disabled)`)?.focus();
    atualizarBotoes();
  }

  /* ---------- finalização ---------- */

  function textoPedido() {
    const { linhas, totais } = resumoPedido();
    const cliente = $("cliente").value.trim();
    const obs = $("observacoes").value.trim();
    const partes = [
      `*Pedido ${config.nomeLoja || "GT Tools"}*`,
      cliente ? `Cliente: ${cliente}` : null,
      `Data: ${new Date().toLocaleDateString("pt-BR")}`,
      "",
      ...linhas.flatMap(({ p, qtd, subtotal }, i) => [
        `${i + 1}) ${p.sku} - ${p.nome}${p.fabricante ? ` (${p.fabricante})` : ""}`,
        `   Qtd: ${qtd} | Unit.: ${textoPreco(p.preco)}${subtotal == null ? "" : ` | Subtotal: ${moeda.format(subtotal)}`}`,
      ]),
      "",
      ...totais.map(([r, v]) => `*${r}: ${v}*`),
      obs ? `\nObservações: ${obs}` : null,
    ];
    return partes.filter((linha) => linha !== null).join("\n");
  }

  const mensagem = (texto) => ($("car-mensagem").textContent = texto);

  function enviarWhatsApp() {
    if (!$("cliente").value.trim()) {
      mensagem("Informe seu nome para enviar o pedido.");
      $("cliente").focus();
      return;
    }
    let numero = String(config.whatsapp || "").replace(/\D/g, "");
    if (numero.length === 10 || numero.length === 11) numero = `55${numero}`;
    if (!numero) {
      mensagem("O WhatsApp da loja ainda não foi configurado. Use “Copiar pedido”.");
      return;
    }
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(textoPedido())}`, "_blank", "noopener");
    mensagem("Abrimos o WhatsApp. Confira a mensagem e toque em enviar.");
  }

  async function copiarPedido() {
    const texto = textoPedido();
    try {
      await navigator.clipboard.writeText(texto);
      mensagem("Pedido copiado.");
    } catch {
      // alternativa para navegadores que bloqueiam a área de transferência
      const area = el("textarea", { readonly: true, "aria-label": "Texto do pedido" });
      area.value = texto;
      $("car-mensagem").after(area);
      area.select();
      const copiou = document.execCommand("copy");
      if (copiou) area.remove();
      mensagem(copiou ? "Pedido copiado." : "Selecione o texto abaixo e copie.");
    }
  }

  function montarImpressao() {
    const { linhas, totais } = resumoPedido();
    const cliente = $("cliente").value.trim();
    const obs = $("observacoes").value.trim();
    const celula = (tag, texto, numero) => el(tag, numero ? { class: "num" } : {}, texto);
    const linha = (tag, valores) => el("tr", {}, ...valores.map((v, i) => celula(tag, v, i >= 2)));
    $("impressao").replaceChildren(
      el("img", { src: "assets/img/logo-completo.png", alt: "GT Tools" }),
      el("h1", {}, "Resumo do pedido"),
      el("p", {}, `Data: ${new Date().toLocaleDateString("pt-BR")}${cliente ? ` · Cliente: ${cliente}` : ""}`),
      el(
        "table",
        {},
        el("thead", {}, linha("th", ["Código", "Produto", "Qtd", "Unitário", "Subtotal"])),
        el(
          "tbody",
          {},
          ...linhas.map(({ p, qtd, subtotal }) =>
            linha("td", [p.sku, `${p.nome}${p.ref ? ` · ${p.ref}` : ""}`, String(qtd), textoPreco(p.preco), subtotal == null ? "—" : moeda.format(subtotal)]),
          ),
        ),
      ),
      ...totais.map(([r, v]) => el("p", { class: "num" }, el("strong", {}, `${r}: ${v}`))),
      obs ? el("p", {}, `Observações: ${obs}`) : "",
      el("p", {}, "Preços e disponibilidade sujeitos a confirmação."),
    );
  }

  /* ---------- eventos ---------- */

  $("busca").addEventListener("input", desenharGrade);
  document.querySelector(".busca").addEventListener("submit", (e) => {
    e.preventDefault();
    $("busca").blur();
  });
  $("limpar-busca").addEventListener("click", () => {
    $("busca").value = "";
    categoria = "";
    desenharCategorias();
    desenharGrade();
  });

  for (const dialogo of document.querySelectorAll("dialog")) {
    dialogo.querySelector("[data-fechar]").addEventListener("click", () => dialogo.close());
    // clique no fundo escuro fecha
    let comecouFora = false;
    dialogo.addEventListener("pointerdown", (e) => (comecouFora = e.target === dialogo));
    dialogo.addEventListener("click", (e) => comecouFora && e.target === dialogo && dialogo.close());
  }

  $("det-menos").addEventListener("click", () => ajustarQtdDetalhe(Number($("det-qtd").value) - 1));
  $("det-mais").addEventListener("click", () => ajustarQtdDetalhe(Number($("det-qtd").value) + 1));
  $("det-qtd").addEventListener("change", () => ajustarQtdDetalhe($("det-qtd").value));
  $("det-adicionar").addEventListener("click", () => {
    const qtd = Math.floor(Number($("det-qtd").value)) || 1;
    definirQtd(aberto.sku, noCarrinho(aberto.sku) + qtd);
    $("detalhe").close();
    avisar(`${aberto.sku} adicionado ao carrinho`);
  });

  $("abrir-carrinho").addEventListener("click", () => {
    $("car-mensagem").textContent = "";
    $("carrinho").showModal();
  });
  $("cliente").value = ler(CHAVE_CLIENTE) || "";
  $("cliente").addEventListener("input", () => gravar(CHAVE_CLIENTE, $("cliente").value));
  $("enviar").addEventListener("click", enviarWhatsApp);
  $("copiar").addEventListener("click", copiarPedido);
  $("imprimir").addEventListener("click", () => window.print());
  $("esvaziar").addEventListener("click", () => {
    if (!confirm("Remover todos os itens do carrinho?")) return;
    carrinho = new Map();
    gravar(CHAVE, "{}");
    atualizarCarrinho();
  });
  window.addEventListener("beforeprint", montarImpressao);
  window.addEventListener("storage", (e) => {
    if (e.key !== CHAVE) return;
    carrinho = carregarCarrinho();
    atualizarCarrinho();
  });

  desenharCategorias();
  desenharGrade();
  atualizarCarrinho();
})();
