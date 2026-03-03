// ===== UPSELL - PIX GATEWAY INTEGRATION =====
const qs = (s, r = document) => r.querySelector(s);
const STORAGE_KEY = 'gateway_config';
let currentTxId = '';
let pollingInterval = null;

function getGatewayConfig() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) return JSON.parse(saved);
    } catch (e) { }
    return null;
}

function amountToCents(amountStr) {
    const clean = amountStr.replace(/[^\d,\.]/g, '').replace(',', '.');
    return Math.round(parseFloat(clean) * 100);
}

function btoa_utf8(str) {
    return btoa(unescape(encodeURIComponent(str)));
}

// Get customer data saved from checkout
function getCustomerData() {
    try {
        const saved = localStorage.getItem('checkout_customer');
        if (saved) return JSON.parse(saved);
    } catch (e) { }
    return { name: "Cliente", email: "cliente@email.com", cpf: "52998224725", phone: "11999999999" };
}

// ===== INIT VALUES FROM PANEL =====
(function init() {
    const config = getGatewayConfig();
    const amount = config?.upsell?.amount || '78,25';
    const uiPrice = qs('#upsell-value');
    if (uiPrice) uiPrice.textContent = 'R$ ' + amount;
    const heading = config?.upsell?.name || 'Pagamento da Taxa Obrigatória';

    document.getElementById('upsell-value').textContent = 'R$ ' + amount;
    document.getElementById('upsell-heading').textContent = heading;
})();

// ===== GATEWAY: IRONPAY (idêntico ao checkout) =====
async function createPixIronPay(config, customerData, amountCents, productName) {
    const creds = config.gateways.ironpay;
    if (!creds.offer_hash || !creds.product_hash) {
        throw new Error('IronPay requer Offer Hash e Product Hash. Preencha no painel.');
    }
    const url = `https://api.ironpayapp.com.br/api/public/v1/transactions?api_token=${encodeURIComponent(creds.token)}`;
    const body = {
        amount: amountCents,
        offer_hash: creds.offer_hash,
        payment_method: "pix",
        customer: {
            name: customerData.name,
            email: customerData.email,
            phone_number: customerData.phone,
            document: customerData.cpf,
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

// ===== GATEWAY: ACTIVEPAY (idêntico ao checkout) =====
async function createPixActivePay(config, customerData, amountCents, productName) {
    const creds = config.gateways.activepay;
    const auth = 'Basic ' + btoa_utf8(creds.public_key + ':' + creds.secret_key);
    const body = {
        amount: amountCents,
        paymentMethod: "pix",
        customer: {
            name: customerData.name,
            email: customerData.email,
            phone: customerData.phone,
            document: {
                number: customerData.cpf,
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

// ===== GATEWAY: UNIPAY/FASTSOFT (idêntico ao checkout) =====
async function createPixUniPay(config, customerData, amountCents, productName) {
    const creds = config.gateways.unipay;
    const auth = 'Basic ' + btoa_utf8('x:' + creds.secret_key);
    const body = {
        amount: amountCents,
        paymentMethod: "PIX",
        customer: {
            name: customerData.name,
            email: customerData.email,
            phone: customerData.phone.replace(/\D/g, ''),
            document: {
                number: customerData.cpf.replace(/\D/g, ''),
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
    console.log('UNIPAY UPSELL PAYLOAD:', JSON.stringify(body, null, 2));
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

// ===== EXTRACT PIX CODE =====
function extractPixCode(data) {
    return data?.pixCopyPaste || data?.pix?.pix_qr_code || data?.data?.pix?.qrcode || data?.pix?.qrcode || data?.pix?.qr_code || data?.qrcode || data?.data?.qrcode || null;
}

function extractTransactionId(data, gateway) {
    if (data?.raw) {
        // If gateway function returned { pixCopyPaste, qrCodeUrl, raw }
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

// ===== GENERATE PIX =====
async function generateUpsellPix() {
    const config = getGatewayConfig();
    if (!config || !config.activeGateway) {
        showError('Nenhum gateway configurado no painel.');
        return;
    }

    const btn = document.getElementById('btn-pay');
    const btnText = document.getElementById('btn-pay-text');
    btn.disabled = true;
    btnText.innerHTML = '<span class="spinner"></span>Gerando Pix...';

    const customer = getCustomerData();
    const amountStr = config.upsell?.amount || '78,25';
    const amountCents = amountToCents(amountStr);

    try {
        let result;
        switch (config.activeGateway) {
            case 'ironpay': result = await createPixIronPay(config, customer, amountCents, "Produto 2"); break;
            case 'activepay': result = await createPixActivePay(config, customer, amountCents, "Produto 2"); break;
            case 'unipay': result = await createPixUniPay(config, customer, amountCents, "Produto 2"); break;
            default: throw new Error('Gateway desconhecido');
        }

        console.log('Upsell PIX result:', result);

        const pixCode = extractPixCode(result);
        currentTxId = extractTransactionId(result, config.activeGateway);

        if (!pixCode) {
            showError('Não foi possível gerar o código PIX. Verifique as credenciais.');
            btn.disabled = false;
            btnText.textContent = 'Pagar Taxa Agora';
            return;
        }

        // Show PIX
        btn.style.display = 'none';
        document.getElementById('pix-section').classList.add('show');
        document.getElementById('pix-code').textContent = pixCode;

        // Render QR
        const qrWrap = document.getElementById('qr-wrap');
        qrWrap.innerHTML = '<div id="qr-render" style="width:192px;height:192px;"></div>';
        try {
            new QRCode(document.getElementById('qr-render'), {
                text: pixCode, width: 192, height: 192,
                colorDark: "#000", colorLight: "#fff",
                correctLevel: QRCode.CorrectLevel.M
            });
        } catch (e) {
            qrWrap.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=192x192&data=${encodeURIComponent(pixCode)}" style="width:192px;height:192px;border-radius:8px;" />`;
        }

        // Start polling
        if (currentTxId) {
            document.getElementById('checking-payment').classList.add('show');
            startPolling(config);
        }

    } catch (err) {
        console.error('Upsell PIX error:', err);
        showError('Erro: ' + err.message);
        btn.disabled = false;
        btnText.textContent = 'Pagar Taxa Agora';
    }
}

// ===== COPY PIX =====
function copyPixCode() {
    const text = document.getElementById('pix-code').textContent;
    navigator.clipboard.writeText(text);
    const btn = document.getElementById('btn-copy');
    btn.textContent = '✓ Copiado!';
    btn.style.background = '#22c55e';
    setTimeout(() => { btn.textContent = 'Copiar código Pix'; btn.style.background = '#e10075'; }, 2500);
}

// ===== POLLING =====
async function checkPaymentStatus(config) {
    if (!currentTxId) return false;

    try {
        let res, data;
        switch (config.activeGateway) {
            case 'ironpay': {
                const creds = config.gateways.ironpay;
                res = await fetch(`https://api.ironpayapp.com.br/api/public/v1/transactions?api_token=${encodeURIComponent(creds.token)}&hash=${currentTxId}`, { headers: { 'Accept': 'application/json' } });
                break;
            }
            case 'activepay': {
                const creds = config.gateways.activepay;
                const auth = 'Basic ' + btoa_utf8(creds.public_key + ':' + creds.secret_key);
                res = await fetch(`https://api.activepay.com.br/v1/transactions/${currentTxId}`, { headers: { 'Authorization': auth, 'Accept': 'application/json' } });
                break;
            }
            case 'unipay': {
                const creds = config.gateways.unipay;
                const auth = 'Basic ' + btoa_utf8('x:' + creds.secret_key);
                res = await fetch(`https://api.fastsoftbrasil.com/api/user/transactions/${currentTxId}`, { headers: { 'Authorization': auth, 'Accept': 'application/json' } });
                break;
            }
        }

        if (!res || !res.ok) return false;
        data = await res.json();
        console.log('Poll status:', data);

        const status = data?.status || data?.data?.status || '';
        const statusLower = String(status).toLowerCase();
        return ['paid', 'approved'].includes(statusLower);
    } catch (e) {
        console.log('Polling error:', e);
        return false;
    }
}

function startPolling(config) {
    if (pollingInterval) clearInterval(pollingInterval);
    pollingInterval = setInterval(async () => {
        const paid = await checkPaymentStatus(config);
        if (paid) {
            clearInterval(pollingInterval);
            document.getElementById('checking-payment').innerHTML = '✅ <strong>Pagamento confirmado!</strong>';
            setTimeout(() => {
                window.location.href = '../iof/';
            }, 1500);
        }
    }, 5000);
}

function showError(msg) {
    const el = document.getElementById('error-msg');
    el.textContent = msg;
    el.style.display = 'block';
}
