// ===== CHECKOUT - MULTI-GATEWAY PIX =====
// Lê a config do localStorage (salva pelo painel) e gera PIX no gateway ativo

const STORAGE_KEY = 'gateway_config';

// Names for Notification
const NAMES = [
    "Maria Silva", "João Santos", "Ana Oliveira", "Pedro Souza", "Juliana Costa",
    "Carlos Pereira", "Fernanda Lima", "Lucas Almeida", "Patrícia Ferreira", "Rafael Rodrigues",
    "Camila Nascimento", "Bruno Araújo", "Letícia Martins", "Diego Barbosa", "Amanda Ribeiro",
    "Thiago Carvalho", "Larissa Gomes", "Felipe Cardoso", "Gabriela Rocha", "Matheus Correia",
    "Bianca Dias", "Gustavo Monteiro", "Isabela Teixeira", "Leonardo Moreira", "Natália Vieira",
    "Eduardo Nunes", "Mariana Mendes", "Vinícius Pinto", "Carolina Batista", "André Cavalcanti"
];

// ===== FORMATAÇÃO & VALIDAÇÃO =====
const formatCPF = (value) => {
    return value.replace(/\D/g, "").slice(0, 11)
        .replace(/(\d{3})(\d)/, "$1.$2")
        .replace(/(\d{3})(\d)/, "$1.$2")
        .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
};

const formatPhone = (value) => {
    return value.replace(/\D/g, "").slice(0, 11)
        .replace(/(\d{2})(\d)/, "($1) $2")
        .replace(/(\d{5})(\d)/, "$1-$2");
};

const validateEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const validatePhone = (v) => v.replace(/\D/g, "").length === 11;
const validateName = (v) => v.trim().split(/\s+/).length >= 2;
const validateCPF = (v) => v.replace(/\D/g, "").length === 11;

const validateField = (field, value) => {
    switch (field) {
        case "email": return !value.trim() ? "E-mail obrigatório" : !validateEmail(value) ? "E-mail inválido" : null;
        case "phone": return !value.trim() ? "Telefone obrigatório" : !validatePhone(value) ? "Telefone inválido" : null;
        case "name": return !value.trim() ? "Nome obrigatório" : !validateName(value) ? "Informe nome e sobrenome" : null;
        case "cpf": return !value.trim() ? "CPF obrigatório" : !validateCPF(value) ? "CPF inválido" : null;
    }
    return null;
};

// ===== ELEMENTOS UI =====
const inputs = {
    email: document.getElementById('email'),
    phone: document.getElementById('phone'),
    name: document.getElementById('name'),
    cpf: document.getElementById('cpf'),
};

const errors = {
    email: document.getElementById('err-email'),
    phone: document.getElementById('err-phone'),
    name: document.getElementById('err-name'),
    cpf: document.getElementById('err-cpf'),
};

const btnGeneratePix = document.getElementById('btn-generate-pix');
const btnText = document.getElementById('btn-text');
const btnLoader = document.getElementById('btn-loader');
const prePixSection = document.getElementById('pre-pix-section');
const postPixSection = document.getElementById('post-pix-section');
const qrImage = document.getElementById('qr-image');
const pixCode = document.getElementById('pix-code');
const btnCopyPix = document.getElementById('btn-copy-pix');
const apiErrorEl = document.getElementById('api-error');

// ===== INIT VALUES FROM PANEL =====
(function init() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            const config = JSON.parse(saved);
            const amount = config?.product?.amount || '98,52';
            const subtotal = document.getElementById('cart-subtotal');
            const total = document.getElementById('cart-total');

            if (subtotal) subtotal.textContent = 'R$ ' + amount;
            if (total) total.textContent = 'R$ ' + amount;
        }
    } catch (e) {
        console.error('Erro ao ler config do painel:', e);
    }
})();

// Máscaras
inputs.phone.addEventListener('input', (e) => { e.target.value = formatPhone(e.target.value); });
inputs.cpf.addEventListener('input', (e) => { e.target.value = formatCPF(e.target.value); });

// Validação no blur
Object.keys(inputs).forEach(field => {
    inputs[field].addEventListener('blur', () => {
        const errStr = validateField(field, inputs[field].value);
        if (errStr) {
            errors[field].textContent = errStr;
            errors[field].classList.remove('hidden');
            inputs[field].classList.add('border-destructive', 'focus:ring-destructive/40');
            inputs[field].classList.remove('border-input', 'focus:ring-ring');
        } else {
            errors[field].classList.add('hidden');
            inputs[field].classList.remove('border-destructive', 'focus:ring-destructive/40');
            inputs[field].classList.add('border-input', 'focus:ring-ring');
        }
    });
});

// ===== LER CONFIG DO PAINEL =====
function getGatewayConfig() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) return JSON.parse(saved);
    } catch (e) { }
    return null;
}

// ===== HELPERS =====
function amountToCents(amountStr) {
    // "98,52" -> 9852
    const clean = amountStr.replace(/[^\d,\.]/g, '').replace(',', '.');
    return Math.round(parseFloat(clean) * 100);
}

function btoa_utf8(str) {
    return btoa(unescape(encodeURIComponent(str)));
}

function extractTransactionId(data, gateway) {
    if (gateway === 'ironpay') return data?.hash || data?.data?.hash || data?.id || data?.data?.id;
    if (gateway === 'activepay') return data?.data?.id || data?.id || data?.data?.secureId;
    if (gateway === 'unipay') return data?.data?.id || data?.id;
    return null;
}

let currentTxId = null;
let pollingInterval = null;

// ===== GATEWAY: IRONPAY =====
async function generatePixIronPay(config, customerData, amountCents, productName) {
    const creds = config.gateways.ironpay;

    // offer_hash e product_hash são OBRIGATÓRIOS no IronPay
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
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        },
        body: JSON.stringify(body)
    });

    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || `Erro IronPay: ${response.status}`);
    }

    const data = await response.json();
    console.log('IronPay response:', data);

    // IronPay: pix.pix_qr_code = copia-e-cola, pix.pix_url = URL do QR
    let pixCopyPaste = data?.pix?.pix_qr_code || data?.pix?.qrcode || data?.pix?.qr_code || data?.qrcode || null;
    let qrCodeUrl = data?.pix?.pix_url || data?.pix?.qr_code_url || null;

    return { pixCopyPaste, qrCodeUrl, raw: data };
}

// ===== GATEWAY: ACTIVEPAY =====
async function generatePixActivePay(config, customerData, amountCents, productName) {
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
        headers: {
            'Authorization': auth,
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        },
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

    // ActivePay: data.pix.qrcode contém o código copia-e-cola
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

// ===== GATEWAY: UNIPAY (FASTSOFT) =====
async function generatePixUniPay(config, customerData, amountCents, productName) {
    const creds = config.gateways.unipay;
    // UniPay/FastSoft: auth é x:SECRET_KEY (literal "x" como prefixo)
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

    const response = await fetch('https://api.fastsoftbrasil.com/api/user/transactions', {
        method: 'POST',
        headers: {
            'Authorization': auth,
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        },
        body: JSON.stringify(body)
    });

    if (!response.ok) {
        let errData = {};
        try { errData = await response.json(); } catch (e) { }
        console.error("FATAL UNIPAY API ERROR RESPONSE:", JSON.stringify(errData, null, 2));
        throw new Error(errData.message ? `${errData.message} | Detalhes: ${JSON.stringify(errData)}` : `Erro UniPay: ${response.status}`);
    }

    const data = await response.json();
    console.log('UniPay response:', data);

    // UniPay: buscar PIX code na resposta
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

// ===== GERAR QR CODE A PARTIR DO TEXTO =====
function renderQRCode(text) {
    const container = document.getElementById('qr-container');
    // Limpar conteúdo anterior
    container.innerHTML = '<div class="relative w-48 h-48"><div id="qr-render" style="width:192px;height:192px;"></div></div>';

    const qrRender = document.getElementById('qr-render');
    try {
        new QRCode(qrRender, {
            text: text,
            width: 192,
            height: 192,
            colorDark: "#000000",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.M
        });
    } catch (e) {
        console.error('Erro ao gerar QR Code:', e);
        // Fallback: usar API externa
        container.innerHTML = `<div class="relative w-48 h-48"><img src="https://api.qrserver.com/v1/create-qr-code/?size=192x192&data=${encodeURIComponent(text)}" alt="QR Code Pix" class="w-full h-full rounded-lg" /></div>`;
    }
}

// ===== BOTÃO GERAR PIX =====
btnGeneratePix.addEventListener('click', async () => {
    let hasError = false;

    // Validar campos
    Object.keys(inputs).forEach(field => {
        const errStr = validateField(field, inputs[field].value);
        if (errStr) {
            errors[field].textContent = errStr;
            errors[field].classList.remove('hidden');
            inputs[field].classList.add('border-destructive', 'focus:ring-destructive/40');
            inputs[field].classList.remove('border-input', 'focus:ring-ring');
            hasError = true;
        } else {
            errors[field].classList.add('hidden');
        }
    });

    if (hasError) return;

    // Verificar se tem gateway configurado
    const config = getGatewayConfig();
    if (!config || !config.activeGateway) {
        apiErrorEl.textContent = "⚠️ Nenhum gateway configurado. Acesse o painel para ativar um gateway.";
        apiErrorEl.classList.remove('hidden');
        return;
    }

    const gwCreds = config.gateways?.[config.activeGateway];
    if (!gwCreds) {
        apiErrorEl.textContent = "⚠️ Credenciais não encontradas para o gateway " + config.activeGateway;
        apiErrorEl.classList.remove('hidden');
        return;
    }

    // Loading
    btnGeneratePix.disabled = true;
    btnText.textContent = "Gerando Pix...";
    btnLoader.classList.remove('hidden');
    apiErrorEl.classList.add('hidden');

    const customerData = {
        name: inputs.name.value.trim(),
        email: inputs.email.value.trim(),
        cpf: inputs.cpf.value.replace(/\D/g, ""),
        phone: inputs.phone.value.replace(/\D/g, "")
    };

    // Salvar dados do cliente para o upsell
    localStorage.setItem('checkout_customer', JSON.stringify(customerData));

    const amountStr = config.product?.amount || '98,52';
    const amountCents = amountToCents(amountStr);
    const productName = config.product?.name || 'Feirão Serasa 2026';

    try {
        let result;

        switch (config.activeGateway) {
            case 'ironpay':
                result = await generatePixIronPay(config, customerData, amountCents, "Produto 1");
                break;
            case 'activepay':
                result = await generatePixActivePay(config, customerData, amountCents, "Produto 1");
                break;
            case 'unipay':
                result = await generatePixUniPay(config, customerData, amountCents, "Produto 1");
                break;
            default:
                throw new Error('Gateway desconhecido: ' + config.activeGateway);
        }

        console.log('Gateway result:', result);

        // Extrair transaction ID para polling
        currentTxId = extractTransactionId(result.raw, config.activeGateway);
        console.log('Transaction ID:', currentTxId);

        // Mostrar seção PIX
        prePixSection.classList.add('hidden');
        postPixSection.classList.remove('hidden');

        const copyText = result.pixCopyPaste || JSON.stringify(result.raw);
        pixCode.textContent = copyText;
        btnCopyPix.dataset.pix = copyText;

        // Gerar QR Code
        if (result.pixCopyPaste) {
            renderQRCode(result.pixCopyPaste);
        } else if (result.qrCodeUrl) {
            document.getElementById('qr-container').innerHTML = `<div class="relative w-48 h-48"><img src="${result.qrCodeUrl}" alt="QR Code Pix" class="w-full h-full rounded-lg" /></div>`;
        } else {
            document.getElementById('qr-container').innerHTML = '<p class="text-xs text-muted-foreground">QR Code indisponível</p>';
        }

        // Iniciar polling de pagamento (5s)
        if (currentTxId) {
            startPaymentPolling(config);
        }

    } catch (err) {
        console.error('Erro ao gerar PIX:', err);
        apiErrorEl.textContent = "❌ " + (err.message || "Erro de conexão. Tente novamente.");
        apiErrorEl.classList.remove('hidden');
    } finally {
        btnGeneratePix.disabled = false;
        btnText.textContent = "Gerar Pix";
        btnLoader.classList.add('hidden');
    }
});

// ===== POLLING DE PAGAMENTO =====
async function checkPaymentStatus(config) {
    if (!currentTxId) return false;
    try {
        let res;
        switch (config.activeGateway) {
            case 'ironpay': {
                const creds = config.gateways.ironpay;
                // IronPay: consulta via ?hash= query param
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
        const data = await res.json();
        console.log('Poll status:', data);
        const status = data?.status || data?.data?.status || '';
        const s = String(status).toLowerCase();
        return ['paid', 'approved'].includes(s);
    } catch (e) {
        console.log('Polling error:', e);
        return false;
    }
}

function startPaymentPolling(config) {
    if (pollingInterval) clearInterval(pollingInterval);
    const checkingEl = document.getElementById('payment-checking');
    if (checkingEl) checkingEl.classList.remove('hidden');

    pollingInterval = setInterval(async () => {
        const paid = await checkPaymentStatus(config);
        if (paid) {
            clearInterval(pollingInterval);
            if (checkingEl) checkingEl.innerHTML = '✅ <strong>Pagamento confirmado! Redirecionando...</strong>';
            // Redirect to upsell after a short delay
            setTimeout(() => {
                window.location.href = '../upsell/';
            }, 2000);
        }
    }, 5000);
}

// ===== COPIAR PIX =====
btnCopyPix.addEventListener('click', () => {
    const text = btnCopyPix.dataset.pix;
    if (!text) return;

    navigator.clipboard.writeText(text);
    btnCopyPix.textContent = "✓ Copiado!";
    btnCopyPix.classList.remove('bg-primary', 'text-primary-foreground');
    btnCopyPix.classList.add('bg-green-600', 'text-white');

    setTimeout(() => {
        btnCopyPix.textContent = "Copiar código Pix";
        btnCopyPix.classList.add('bg-primary', 'text-primary-foreground');
        btnCopyPix.classList.remove('bg-green-600', 'text-white');
    }, 2500);
});

// ===== NOTIFICAÇÃO SOCIAL PROOF =====
const notificationEl = document.getElementById('social-proof');
const spName = document.getElementById('sp-name');
const spValue = document.getElementById('sp-value');

const getRandomValue = () => {
    const min = 91.24;
    const max = 653.13;
    return (Math.random() * (max - min) + min).toFixed(2).replace(".", ",");
};

const playSound = () => {
    try {
        const windowAudioContext = window.AudioContext || window.webkitAudioContext;
        if (!windowAudioContext) return;
        const ctx = new windowAudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = 880;
        osc.type = "sine";
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.3);
    } catch (e) { }
};

let lastIndex = -1;

const showNotification = () => {
    let index;
    do {
        index = Math.floor(Math.random() * NAMES.length);
    } while (index === lastIndex);

    lastIndex = index;
    spName.textContent = NAMES[index];
    spValue.textContent = "R$ " + getRandomValue();

    notificationEl.classList.remove('-translate-y-full', 'opacity-0');
    notificationEl.classList.add('translate-y-0', 'opacity-100');
    playSound();

    setTimeout(() => {
        notificationEl.classList.add('-translate-y-full', 'opacity-0');
        notificationEl.classList.remove('translate-y-0', 'opacity-100');
    }, 5000);
};

// Iniciar notificações
setTimeout(() => {
    showNotification();
    setInterval(showNotification, 30000);
}, 5000);

// ===== INICIALIZAR VALORES DO CARRINHO =====
(function initCartValues() {
    const config = getGatewayConfig();
    const amount = config?.product?.amount || '98,52';
    const productName = config?.product?.name || 'Feirão Serasa 2026';

    const nameEl = document.getElementById('cart-product-name');
    const descEl = document.getElementById('cart-product-desc');
    const subtotalEl = document.getElementById('cart-subtotal');
    const totalEl = document.getElementById('cart-total');

    if (nameEl) nameEl.textContent = productName;
    if (descEl) descEl.textContent = productName;
    if (subtotalEl) subtotalEl.textContent = 'R$ ' + amount;
    if (totalEl) totalEl.textContent = 'R$ ' + amount;
})();
