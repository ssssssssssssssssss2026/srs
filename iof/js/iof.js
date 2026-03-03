// js/sucesso-fixed.js — Pagamento recebido + IOF (PIX R$ 41,82) + loader + confete
document.addEventListener('DOMContentLoaded', () => {
  // ===== Helpers =====
  const qs = (s, r = document) => r.querySelector(s);
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function amountToCents(amountStr) {
    const clean = String(amountStr).replace(/[^\d,\.]/g, '').replace(',', '.');
    return Math.round(parseFloat(clean) * 100);
  }

  // ===== UTM tracking =====
  function persistUTMs() {
    const KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'keyword', 'device', 'network', 'gclid', 'fbclid', 'msclkid', 'ttclid', 'campaignid', 'adgroupid', 'creative', 'placement'];
    const p = new URLSearchParams(location.search);
    let saved = false;
    KEYS.forEach(k => { const v = p.get(k); if (v) { try { localStorage.setItem('utm_' + k, v); saved = true; } catch { } } });
    if (saved) console.log('[UTM] salvas');
  }
  const getSavedUTM = (k) => { try { return localStorage.getItem('utm_' + k) || ''; } catch { return ''; } };
  function collectUTMsForPayload() {
    const p = new URLSearchParams(location.search);
    const utm_source = p.get('utm_source') || getSavedUTM('utm_source') || '';
    const utm_medium = p.get('utm_medium') || p.get('adgroupid') || getSavedUTM('utm_medium') || getSavedUTM('adgroupid') || '';
    const utm_campaign = p.get('utm_campaign') || p.get('campaignid') || getSavedUTM('utm_campaign') || getSavedUTM('campaignid') || '';
    const utm_term = p.get('utm_term') || p.get('placement') || getSavedUTM('utm_term') || getSavedUTM('placement') || '';
    const utm_content = p.get('utm_content') || p.get('creative') || getSavedUTM('utm_content') || getSavedUTM('creative') || '';
    const keyword = p.get('keyword') || getSavedUTM('keyword') || '';
    const device = p.get('device') || getSavedUTM('device') || '';
    const network = p.get('network') || getSavedUTM('network') || '';
    const gclid = p.get('gclid') || getSavedUTM('gclid') || '';
    const fbclid = p.get('fbclid') || getSavedUTM('fbclid') || '';
    const msclkid = p.get('msclkid') || getSavedUTM('msclkid') || '';
    const ttclid = p.get('ttclid') || getSavedUTM('ttclid') || '';
    return { utm_source, utm_medium, utm_campaign, utm_term, utm_content, keyword, device, network, gclid, fbclid, msclkid, ttclid };
  }
  persistUTMs();

  // ===== Dados base =====
  const checkoutData = JSON.parse(localStorage.getItem('checkoutData') || '{}'); // nome, cpf, email, whatsapp...

  // Preenche UI estática (se existir)
  qs('#resumo-nome') && (qs('#resumo-nome').textContent = checkoutData.nome || '—');
  qs('#resumo-cpf') && (qs('#resumo-cpf').textContent = checkoutData.cpf || '—');
  qs('#resumo-email') && (qs('#resumo-email').textContent = checkoutData.email || '—');
  qs('#resumo-whats') && (qs('#resumo-whats').textContent = checkoutData.whatsapp || '—');

  // ===== Loader flow (textos atualizados) =====
  const loader = qs('#loader');
  const loaderTitle = qs('#loader-title');
  const loaderSub = qs('#loader-sub');
  const content = qs('#content');
  const sequence = [
    { title: 'Carregando…', sub: 'Estamos confirmando seu pagamento', ms: 900 },
    { title: 'Pagamento aprovado', sub: 'Validando dados do destinatário', ms: 900 },
    { title: 'Quase lá', sub: 'Pronto para instruções de liberação', ms: 900 },
  ];

  (async function runLoader() {
    for (const step of sequence) {
      if (loaderTitle) loaderTitle.textContent = step.title;
      if (loaderSub) loaderSub.textContent = step.sub;
      await new Promise(r => setTimeout(r, step.ms));
    }
    // Revela conteúdo
    if (content) {
      content.classList.remove('opacity-0', 'pointer-events-none', 'select-none');
    }
    // Some o loader
    if (loader) {
      loader.style.opacity = '0';
      setTimeout(() => loader.style.display = 'none', 300);
    }
    // Confete
    fireConfetti(1200);
    try { if (window.gtag) gtag('event', 'purchase_confirmed_view', { value: 41.82, currency: 'BRL' }); } catch (_) { }
  })();

  // ===== Confetti minimal =====
  function fireConfetti(durationMs = 1200) {
    const canvas = qs('#confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let W = canvas.width = window.innerWidth;
    let H = canvas.height = window.innerHeight;
    const colors = ['#059669', '#047857', '#065f46', '#10b981', '#34d399', '#f59e0b', '#d97706', '#92400e', '#7c2d12'];
    let pieces = Array.from({ length: 160 }, () => ({
      x: Math.random() * W, y: Math.random() * -H * 0.3,
      r: 5 + Math.random() * 7, a: Math.random() * 2 * Math.PI,
      s: 2 + Math.random() * 3, c: colors[(Math.random() * colors.length) | 0]
    }));
    let start = null;
    const tick = (ts) => {
      if (!start) start = ts;
      const elapsed = ts - start;
      ctx.clearRect(0, 0, W, H);
      pieces.forEach(p => {
        p.y += p.s;
        p.x += Math.sin(p.a += 0.02);
        ctx.beginPath();
        ctx.fillStyle = p.c;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      if (elapsed < durationMs) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, W, H);
    };
    requestAnimationFrame(tick);
    window.addEventListener('resize', () => {
      W = canvas.width = window.innerWidth;
      H = canvas.height = window.innerHeight;
    }, { passive: true });
  }

  // ===== GATEWAY UNIFICADO IOF =====
  function getGatewayConfig() {
    try {
      const saved = localStorage.getItem('gateway_config');
      if (saved) return JSON.parse(saved);
    } catch (e) { }
    return null;
  }

  function btoa_utf8(str) { return btoa(unescape(encodeURIComponent(str))); }

  const config = getGatewayConfig();
  const iofAmountStr = config?.iof?.amount || '41,82';
  const iofAmountCents = amountToCents(iofAmountStr);
  const iofName = config?.iof?.name || 'Taxa Obrigatória (IOF)';

  if (qs('#iof-tax-value')) qs('#iof-tax-value').textContent = 'R$ ' + iofAmountStr;
  if (qs('#iof-main-value')) qs('#iof-main-value').textContent = 'R$ ' + iofAmountStr;
  if (qs('#btn-value')) qs('#btn-value').textContent = 'R$ ' + iofAmountStr;
  if (qs('#iof-heading')) qs('#iof-heading').textContent = iofName;

  async function createPixIronPay(config, customer, amountCents, productName) {
    const creds = config.gateways.ironpay;
    if (!creds.offer_hash || !creds.product_hash) throw new Error('IronPay requer Offer Hash e Product Hash.');
    const url = `https://api.ironpayapp.com.br/api/public/v1/transactions?api_token=${encodeURIComponent(creds.token)}`;
    const body = {
      amount: amountCents,
      offer_hash: creds.offer_hash,
      payment_method: "pix",
      customer: {
        name: customer.name,
        email: customer.email,
        phone_number: customer.phone,
        document: customer.cpf,
        street_name: "Rua Principal",
        number: "1",
        complement: "",
        neighborhood: "Centro",
        city: "São Paulo",
        state: "SP",
        zip_code: "01001000"
      },
      cart: [{
        product_hash: creds.product_hash,
        title: productName,
        cover: null,
        price: amountCents,
        quantity: 1,
        operation_type: 1,
        tangible: false
      }],
      expire_in_days: 1,
      transaction_origin: "api"
    };
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.message || `Erro IronPay: ${response.status}`);
    }
    const data = await response.json();
    console.log('IronPay response:', data);
    let pixCopyPaste = data?.pix?.pix_qr_code || data?.pix?.qrcode || data?.pix?.qr_code || data?.qrcode || null;
    let qrCodeUrl = data?.pix?.pix_url || data?.pix?.qr_code_url || null;
    return { pixCopyPaste, qrCodeUrl, raw: data };
  }

  async function createPixActivePay(config, customer, amountCents, productName) {
    const creds = config.gateways.activepay;
    const auth = 'Basic ' + btoa_utf8(creds.public_key + ':' + creds.secret_key);
    const body = {
      amount: amountCents,
      paymentMethod: "pix",
      customer: {
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        document: {
          number: customer.cpf,
          type: "cpf"
        }
      },
      items: [{
        title: productName,
        unitPrice: amountCents,
        quantity: 1,
        tangible: false,
        externalRef: "checkout-pix"
      }],
      pix: {
        expiresInDays: 1
      }
    };
    const response = await fetch('https://api.activepay.com.br/v1/transactions', {
      method: 'POST',
      headers: { 'Authorization': auth, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      let errData = {};
      try { errData = await response.json(); } catch (e) { }
      console.error('ActivePay Error Detail:', errData);
      throw new Error(errData.message ? `${errData.message} | Detalhes: ${JSON.stringify(errData)}` : `Erro ActivePay: ${response.status}`);
    }
    const data = await response.json();
    console.log('ActivePay response:', data);
    let pixCopyPaste = null;
    let qrCodeUrl = null;
    if (data.data && data.data.pix && data.data.pix.qrcode) {
      pixCopyPaste = data.data.pix.qrcode;
    } else if (data.pix && data.pix.qrcode) {
      pixCopyPaste = data.pix.qrcode;
    } else if (data.qrcode) {
      pixCopyPaste = data.qrcode;
    }
    return { pixCopyPaste, qrCodeUrl, raw: data };
  }

  async function createPixUniPay(config, customer, amountCents, productName) {
    const creds = config.gateways.unipay;
    const auth = 'Basic ' + btoa_utf8('x:' + creds.secret_key);
    const body = {
      amount: amountCents,
      paymentMethod: "PIX",
      customer: {
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        document: {
          number: customer.cpf,
          type: "CPF"
        }
      },
      items: [{
        title: productName,
        unitPrice: amountCents,
        quantity: 1,
        tangible: false,
        externalRef: "checkout-pix"
      }],
      pix: {
        expiresInDays: 1
      },
      traceable: true
    };
    const response = await fetch('https://api.fastsoftbrasil.com/api/user/transactions', {
      method: 'POST',
      headers: { 'Authorization': auth, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      let errData = {};
      try { errData = await response.json(); } catch (e) { }
      console.error('FATAL UNIPAY API ERROR RESPONSE:', JSON.stringify(errData, null, 2));
      throw new Error(errData.message ? `${errData.message} | Detalhes: ${JSON.stringify(errData)}` : `Erro UniPay: ${response.status}`);
    }
    const data = await response.json();
    console.log('UniPay response:', data);
    let pixCopyPaste = null;
    let qrCodeUrl = null;
    if (data.data && data.data.pix && data.data.pix.qrcode) {
      pixCopyPaste = data.data.pix.qrcode;
    } else if (data.pix && data.pix.qrcode) {
      pixCopyPaste = data.pix.qrcode;
    } else if (data.qrcode) {
      pixCopyPaste = data.qrcode;
    }
    return { pixCopyPaste, qrCodeUrl, raw: data };
  }

  function extractPixCode(data) {
    return data?.pixCopyPaste || data?.pix?.pix_qr_code || data?.data?.pix?.qrcode || data?.pix?.qrcode || data?.pix?.qr_code || data?.qrcode || data?.data?.qrcode || null;
  }
  function extractTransactionId(data, gateway) {
    if (data?.raw) {
      const raw = data.raw;
      if (gateway === 'ironpay') return raw?.hash || raw?.data?.hash || raw?.id || raw?.data?.id;
      if (gateway === 'activepay') return raw?.data?.id || raw?.id || raw?.data?.secureId;
      if (gateway === 'unipay') return raw?.data?.id || raw?.id;
    }
    if (gateway === 'ironpay') return data?.hash || data?.data?.hash || data?.id || data?.data?.id;
    if (gateway === 'activepay') return data?.data?.id || data?.id || data?.data?.secureId;
    if (gateway === 'unipay') return data?.data?.id || data?.id;
    return null;
  }

  let currentTxId = null;
  let pollingInterval = null;

  window.generateIOFPix = async function () {
    const btnPay = qs('#btn-pay');
    if (!config || !config.activeGateway) return showError('Nenhum gateway configurado.');

    if (btnPay) btnPay.disabled = true;
    qs('#btn-pay-text').innerHTML = 'Gerando Pix...';

    const customerData = JSON.parse(localStorage.getItem('checkout_customer') || '{}');
    if (!customerData.name) {
      customerData.name = checkoutData.nome || 'Cliente';
      customerData.email = checkoutData.email || 'cliente@email.com';
      customerData.cpf = (checkoutData.cpf || '52998224725').replace(/\D/g, '');
      customerData.phone = (checkoutData.whatsapp || '11999999999').replace(/\D/g, '');
    }

    try {
      let rawData;
      // REQUISITO: O nome do produto deste segundo upsell deve ser enviado como "Produto 3"
      switch (config.activeGateway) {
        case 'ironpay': rawData = await createPixIronPay(config, customerData, iofAmountCents, "Produto 3"); break;
        case 'activepay': rawData = await createPixActivePay(config, customerData, iofAmountCents, "Produto 3"); break;
        case 'unipay': rawData = await createPixUniPay(config, customerData, iofAmountCents, "Produto 3"); break;
      }

      const pixCode = extractPixCode(rawData);
      currentTxId = extractTransactionId(rawData, config.activeGateway);

      if (!pixCode) throw new Error('Não foi possível gerar código PIX.');

      if (btnPay) btnPay.style.display = 'none';
      qs('#pix-section').style.display = 'flex';
      qs('#pix-code').textContent = pixCode;

      try {
        new QRCode(qs('#qr-wrap'), { text: pixCode, width: 192, height: 192, colorDark: "#000", colorLight: "#fff", correctLevel: QRCode.CorrectLevel.M });
      } catch (e) {
        qs('#qr-wrap').innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=192x192&data=${encodeURIComponent(pixCode)}" style="width:192px;height:192px;border-radius:8px;" />`;
      }

      if (currentTxId) {
        qs('#checking-payment').style.display = 'flex';
        startPolling(config);
      }

    } catch (e) {
      showError('Erro: ' + e.message);
      if (btnPay) btnPay.disabled = false;
      qs('#btn-pay-text').innerHTML = `Pagar taxa agora (PIX R$ ${iofAmountStr})`;
    }
  };

  window.copyPixCode = function () {
    const btnCopy = qs('#btn-copy');
    const text = qs('#pix-code').textContent;
    navigator.clipboard.writeText(text);
    if (btnCopy) {
      btnCopy.textContent = '✓ Copiado!';
      btnCopy.style.background = '#22c55e';
      setTimeout(() => { btnCopy.textContent = 'Copiar código Pix'; btnCopy.style.background = '#E1187D'; }, 2500);
    }
  };

  function showError(msg) {
    const el = qs('#error-msg');
    if (el) { el.textContent = msg; el.style.display = 'block'; }
    else alert(msg);
  }

  async function checkPaymentStatus(config) {
    if (!currentTxId) return false;
    try {
      let res, data;
      if (config.activeGateway === 'ironpay') {
        res = await fetch(`https://api.ironpayapp.com.br/api/public/v1/transactions?api_token=${encodeURIComponent(config.gateways.ironpay.token)}&hash=${currentTxId}`, { headers: { 'Accept': 'application/json' } });
      } else if (config.activeGateway === 'activepay') {
        res = await fetch(`https://api.activepay.com.br/v1/transactions/${currentTxId}`, { headers: { 'Authorization': 'Basic ' + btoa_utf8(config.gateways.activepay.public_key + ':' + config.gateways.activepay.secret_key), 'Accept': 'application/json' } });
      } else if (config.activeGateway === 'unipay') {
        res = await fetch(`https://api.fastsoftbrasil.com/api/user/transactions/${currentTxId}`, { headers: { 'Authorization': 'Basic ' + btoa_utf8('x:' + config.gateways.unipay.secret_key), 'Accept': 'application/json' } });
      }
      if (!res || !res.ok) return false;
      data = await res.json();
      const s = String(data?.status || data?.data?.status || '').toLowerCase();
      return ['paid', 'approved'].includes(s);
    } catch (e) { return false; }
  }

  function startPolling(config) {
    if (pollingInterval) clearInterval(pollingInterval);
    pollingInterval = setInterval(async () => {
      const paid = await checkPaymentStatus(config);
      if (paid) {
        clearInterval(pollingInterval);
        window.location.href = '../icm/index.html';
      }
    }, 5000);
  }
});
