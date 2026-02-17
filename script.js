// --- Smart Database & Market Rules ---
import { db } from './firebase-config.js';
import { collection, getDocs, doc, setDoc, getDoc, updateDoc, addDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Initialize empty, will be filled from Firestore
let MASTER_DB = {};
window.MASTER_DB = MASTER_DB; // Expose for debugging

// Default Data for Seeding
const DEFAULT_PRODUCTS = {
    "8901063141154": { id: "8901063141154", name: "Parle-G Gold Biscuits", mrp: 15, price: 12, category: "Bakery", suggestion: "MLK001", suggestionMsg: "Dip these in fresh milk!" },
    "8901719123456": { id: "8901719123456", name: "Britannia Multigrain", mrp: 55, price: 48, category: "Bakery", suggestion: "BTR001", suggestionMsg: "Add Butter for a perfect morning?" },
    "BTR001": { id: "BTR001", name: "Amul Butter 100g", mrp: 60, price: 56, category: "Dairy" },
    "MLK001": { id: "MLK001", name: "Amul Taaza 500ml", mrp: 30, price: 28, category: "Dairy" },
    "8901491101836": { id: "8901491101836", name: "Lays Maxx Macho", mrp: 25, price: 22, category: "Snacks", suggestion: "COL001", suggestionMsg: "Chips & Cold Drink? Best combo!" },
    "COL001": { id: "COL001", name: "Diet Coke 300ml", mrp: 40, price: 35, category: "Beverages" },
    "8901058847054": { id: "8901058847054", name: "Maggi Noodles 4pk", mrp: 60, price: 54, category: "Instant Food", suggestion: "MLK001", suggestionMsg: "Making it creamy? Use some milk!" },
    "7622202818332": { id: "7622202818332", name: "Cadbury Dairy Milk", mrp: 10, price: 9, category: "Sweets" }
};

async function initDatabase() {
    try {
        console.log("Connecting to Firestore...");
        const querySnapshot = await getDocs(collection(db, "products"));

        if (querySnapshot.empty) {
            console.log("Database empty. Seeding default products...");
            seedDatabase();
            MASTER_DB = DEFAULT_PRODUCTS;
        } else {
            MASTER_DB = {};
            querySnapshot.forEach((doc) => {
                MASTER_DB[doc.id] = doc.data();
            });
            console.log("Loaded products from Firestore:", Object.keys(MASTER_DB).length);
        }
    } catch (e) {
        console.error("Error loading database:", e);
        showToast("Offline Mode used", "wifi-off");
        MASTER_DB = DEFAULT_PRODUCTS; // Fallback
    }
}

async function seedDatabase() {
    for (const [key, val] of Object.entries(DEFAULT_PRODUCTS)) {
        try {
            await setDoc(doc(db, "products", key), val);
        } catch (e) {
            console.error("Error seeding:", e);
        }
    }
    showToast("Database Initialized!", "database");
}

// --- State Management ---
let state = {
    currentUser: JSON.parse(localStorage.getItem('scart_current_user') || 'null'),
    cart: [],
    history: [],
    budget: 5000,
    points: 0,
    scanner: null,
    scanMode: 'product',
    modalQty: 1,
    pageHistory: [] // Stack for navigation
};

// --- Authentication Functions ---
function hashPassword(password) {
    let hash = 0;
    for (let i = 0; i < password.length; i++) {
        const char = password.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return hash.toString(16);
}

async function handleSignup(event) {
    event.preventDefault();
    const name = document.getElementById('signup-name').value;
    const email = document.getElementById('signup-email').value;
    const phone = document.getElementById('signup-phone').value;
    const password = document.getElementById('signup-password').value;
    const budget = parseFloat(document.getElementById('signup-budget').value);

    try {
        // Check if user exists
        const userRef = doc(db, "users", email);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
            showToast('Email already registered', 'alert-circle');
            return;
        }

        // Create new user
        const newUser = {
            id: Date.now(),
            name,
            email,
            phone,
            password: hashPassword(password),
            budget,
            points: 0,
            createdAt: new Date().toISOString()
        };

        await setDoc(userRef, newUser);

        showToast('Account created successfully!', 'check-circle');

        // Auto login
        state.currentUser = newUser;
        localStorage.setItem('scart_current_user', JSON.stringify(newUser)); // Keep session locally

        setTimeout(() => showPage('mode-selection'), 1000);
    } catch (e) {
        console.error("Signup Error", e);
        // Show specific error to user
        showToast(`Error: ${e.code || e.message}`, "alert-circle", 5000);
    }
}

async function handleLogin(event) {
    event.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;

    try {
        const userRef = doc(db, "users", email);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
            const user = userSnap.data();
            if (user.password === hashPassword(password)) {
                state.currentUser = user;
                localStorage.setItem('scart_current_user', JSON.stringify(user)); // Keep session
                showToast(`Welcome back, ${user.name}!`, 'user-check');

                // Load user data (History is now separate)
                await loadUserData();

                setTimeout(() => showPage('mode-selection'), 1000);
            } else {
                showToast('Invalid password', 'alert-circle');
            }
        } else {
            showToast('User not found', 'alert-circle');
        }
    } catch (e) {
        console.error("Login Error", e);
        showToast("Login failed (Network?)", "wifi-off");
    }
}

function handleLogout() {
    // Save current cart and history to user before logout
    if (state.currentUser) {
        saveUserData();
    }

    state.currentUser = null;
    state.cart = [];
    state.history = [];
    state.budget = 5000;
    state.points = 0;

    localStorage.removeItem('scart_current_user');
    showToast('Signed out successfully', 'log-out');

    setTimeout(() => showPage('login-screen'), 500);
}

async function loadUserData() {
    if (!state.currentUser) return;

    // Refresh core data
    const userRef = doc(db, "users", state.currentUser.email);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
        const data = userSnap.data();
        state.budget = data.budget || 5000;
        state.points = data.points || 0;
        // Update local state mirror
        state.currentUser.budget = state.budget;
        state.currentUser.points = state.points;
    }

    // Load History from Subcollection
    const historyRef = collection(db, "users", state.currentUser.email, "orders");
    const historySnap = await getDocs(historyRef);
    state.history = [];
    historySnap.forEach(doc => {
        state.history.push({ ...doc.data(), firestoreId: doc.id });
    });
    // Sort by date desc
    state.history.sort((a, b) => new Date(b.date) - new Date(a.date));

    document.getElementById('budget-input').value = state.budget;
}

async function saveUserData() {
    if (!state.currentUser) return;

    try {
        await updateDoc(doc(db, "users", state.currentUser.email), {
            budget: state.budget,
            points: state.points
        });

        // Update local session
        state.currentUser.budget = state.budget;
        state.currentUser.points = state.points;
        localStorage.setItem('scart_current_user', JSON.stringify(state.currentUser));
    } catch (e) {
        console.error("Save Error", e);
    }
}

function updateProfileDisplay() {
    if (!state.currentUser) return;

    const user = state.currentUser;
    document.getElementById('profile-name').textContent = user.name;
    document.getElementById('profile-email').textContent = user.email;
    document.getElementById('profile-phone').textContent = user.phone;
    document.getElementById('profile-avatar').textContent = user.name.charAt(0).toUpperCase();

    document.getElementById('profile-points').textContent = user.points || 0;
    document.getElementById('profile-points-value').textContent = Math.floor((user.points || 0) / 10);
    document.getElementById('profile-budget').textContent = user.budget || 5000;

    // Update loyalty display
    const points = user.points || 0;
    let tier = 'Silver Member';
    let tierPct = (points / 1000) * 100;
    if (points >= 1000) tier = 'Gold Member';
    if (points >= 2500) tier = 'Platinum Member';
    if (tierPct > 100) tierPct = 100;

    document.getElementById('loyalty-tier').textContent = tier;
    document.getElementById('tier-progress').textContent = points >= 1000 ? 'Max Tier Reached!' : `${1000 - points} points to Gold`;
    document.getElementById('tier-progress-bar').style.width = tierPct + '%';
    document.getElementById('loyalty-points-display').textContent = points;
}

// --- Auth Check on Init ---
function checkAuthStatus() {
    const savedUser = localStorage.getItem('scart_current_user');
    if (savedUser) {
        state.currentUser = JSON.parse(savedUser);
        // Async refresh in background
        loadUserData().catch(e => console.log("Background sync failed", e));
    }
}

// --- Core Functions ---
async function init() {
    lucide.createIcons();
    checkAuthStatus();
    await initDatabase();

    // Skip to mode selection if logged in
    if (state.currentUser) {
        // Replace initial state so we don't back into splash
        history.replaceState({ pageId: 'mode-selection' }, null, "#mode-selection");
        setTimeout(() => showPage('mode-selection', false), 2000);
    } else {
        setTimeout(() => {
            history.replaceState({ pageId: 'onboarding' }, null, "#onboarding");
            showPage('onboarding', false);
            startOnboardingCarousel();
        }, 2000);
    }
    updateDashboard();
}

// --- Onboarding Carousel ---
let slideInterval;
let currentSlide = 0;
const slides = [
    {
        icon: 'sparkles',
        title: 'Skip The<br>Queue Forever',
        desc: 'Scan, Pay, and Walk out. Experience the future of offline shopping with Smart assistance.'
    },
    {
        icon: 'compass',
        title: 'Your Personal<br>Shopping Guide',
        desc: 'Get real-time budget alerts and product suggestions as you shop.'
    },
    {
        icon: 'gift',
        title: 'Rewards &<br>Exclusive Deals',
        desc: 'Earn loyalty points on every purchase and unlock Gold Member benefits.'
    }
];

function startOnboardingCarousel() {
    if (slideInterval) clearInterval(slideInterval);
    slideInterval = setInterval(() => {
        currentSlide = (currentSlide + 1) % slides.length;
        updateSlide(currentSlide);
    }, 3000);
}

function updateSlide(index) {
    const s = slides[index];
    const container = document.getElementById('slide-container');
    const dots = document.getElementById('onboarding-dots').children;
    const icon = document.getElementById('slide-icon');

    // Fade out
    container.style.opacity = '0';
    container.style.transform = 'translateY(10px) scale(0.95)';

    setTimeout(() => {
        document.getElementById('onboarding-title').innerHTML = s.title;
        document.getElementById('onboarding-desc').innerText = s.desc;
        icon.setAttribute('data-lucide', s.icon);
        lucide.createIcons();

        // Fade in
        container.style.opacity = '1';
        container.style.transform = 'translateY(0) scale(1)';

        // Update dots
        Array.from(dots).forEach((d, i) => {
            if (i === index) {
                d.className = "w-8 h-2 rounded-full bg-indigo-600 transition-all duration-300";
            } else {
                d.className = "w-2 h-2 rounded-full bg-slate-200 transition-all duration-300";
            }
        });
    }, 250);
}

// --- Navigation & History API ---
window.addEventListener('popstate', (event) => {
    if (event.state && event.state.pageId) {
        showPage(event.state.pageId, false); // false = don't push to history again
    } else {
        // Fallback for initial state or if state is missing
        showPage('mode-selection', false);
    }
});

function showPage(pageId, pushToHistory = true) {
    if (typeof slideInterval !== 'undefined' && slideInterval) clearInterval(slideInterval);

    // Auth protection for customer pages
    const protectedPages = ['customer-dashboard', 'cart-screen', 'purchase-history', 'loyalty-rewards', 'profile-screen', 'edit-budget', 'budget-planner'];
    if (protectedPages.includes(pageId) && !state.currentUser && pageId !== 'login-screen' && pageId !== 'signup-screen') {
        showToast('Please login to continue', 'lock');
        showPage('login-screen', true); // Push login to history so they can back out if they want? Or replace? Let's push.
        return;
    }

    if (pushToHistory) {
        history.pushState({ pageId: pageId }, null, `#${pageId}`);
    }

    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(pageId).classList.add('active');

    const nav = document.getElementById('bottom-nav');
    const customerPages = ['customer-dashboard', 'cart-screen', 'purchase-history', 'loyalty-rewards', 'profile-screen', 'edit-budget', 'budget-planner', 'store-selection', 'about-project'];

    if (customerPages.includes(pageId)) {
        nav.classList.remove('hidden');
        nav.classList.add('flex');
        updateNavIcons(pageId);
    } else {
        nav.classList.add('hidden');
        nav.classList.remove('flex');
    }

    if (pageId === 'customer-dashboard') {
        updateDashboard();
        updateProfileDisplay();
    }
    if (pageId === 'cart-screen') renderCart();
    if (pageId === 'purchase-history') renderHistory();
    if (pageId === 'profile-screen' || pageId === 'edit-budget') {
        updateProfileDisplay();
        if (pageId === 'edit-budget') {
            document.getElementById('edit-budget-input').value = state.currentUser?.budget || 5000;
        }
    }
    if (pageId === 'loyalty-rewards') updateProfileDisplay();
    window.scrollTo(0, 0);
}

function goBack() {
    // If there is history to go back to, use browser back
    if (history.state) {
        history.back();
    } else {
        // Fallback if accessed directly (though rare in SPA)
        showPage('customer-dashboard');
    }
}

function showToast(msg, icon = 'check', duration = 3000) {
    const toast = document.getElementById('toast');
    const toastMsg = document.getElementById('toast-msg');
    const toastIcon = document.getElementById('toast-icon');

    toastMsg.innerText = msg;
    toastIcon.innerHTML = `<i data-lucide="${icon}" class="w-4 h-4"></i>`;
    lucide.createIcons();

    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), duration);
}

function updateNavIcons(activeId) {
    const btns = { 'customer-dashboard': 'nav-home', 'cart-screen': 'nav-cart', 'about-project': 'nav-about' };
    document.querySelectorAll('#bottom-nav button').forEach(b => b.classList.remove('nav-active'));
    if (btns[activeId]) document.getElementById(btns[activeId]).classList.add('nav-active');
}

// --- Store Selection Logic ---
function setMode(mode) {
    if (mode === 'customer') {
        showPage('store-selection'); // Redirect to Store Selection
    } else {
        showToast("Welcome Cashier", "store");
        showPage('cashier-dashboard');
    }
}

function selectStore(storeName) {
    state.currentStore = storeName;
    // Update Dashboard Header
    const header = document.querySelector('#customer-dashboard h2 p');
    if (header) header.innerText = storeName; // Just in case we add it dynamically

    // Or update the "Main Branch" text
    const branchText = document.querySelector('#customer-dashboard p.tracking-widest');
    if (branchText) branchText.innerText = storeName;

    showToast(`Welcome to ${storeName}`, "map-pin");
    showPage('customer-dashboard');
}

function startScanning(mode) {
    state.scanMode = mode;
    document.getElementById('scanner-mode-label').innerText = mode === 'product' ? 'Scanning Item' : 'Verifying Cart';
    showPage('scanner-screen');

    if (state.scanner) state.scanner.clear();
    state.scanner = new Html5Qrcode("reader");
    const config = { fps: 20, qrbox: { width: 250, height: 250 }, aspectRatio: 1.0 };

    state.scanner.start({ facingMode: "environment" }, config, (decodedText) => {
        onScanMatch(decodedText);
    }).catch(err => {
        showToast("Camera Error: Allow access", "x-circle");
    });
}

function stopScanning() {
    if (state.scanner) {
        state.scanner.stop().then(() => state.scanner.clear());
    }
}

function playScanSound() {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;

        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(1200, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(800, ctx.currentTime + 0.15);

        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);

        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.15);
    } catch (e) { console.error("Audio error", e); }
}

function manualScan() {
    const val = document.getElementById('manual-barcode').value;
    if (val) onScanMatch(val);
}

function onScanMatch(code) {
    code = String(code).trim();
    try {
        const data = JSON.parse(code);
        if (data.type === 'SCART_CART' && state.scanMode === 'cashier') {
            playScanSound();
            stopScanning();
            handleCashierVerify(data);
            return;
        }
    } catch (e) { }

    if (state.scanMode === 'product') {
        playScanSound();
        const product = MASTER_DB[code] || { id: code, name: "Generic Item", mrp: 50, price: 45, category: "Essentials" };
        showProductModal(product);
        if (state.scanner) state.scanner.pause();
    }
}

function showProductModal(product) {
    const modal = document.getElementById('product-modal');
    modal.classList.remove('hidden');
    document.getElementById('modal-name').innerText = product.name;
    document.getElementById('modal-category').innerText = product.category;
    document.getElementById('modal-price').innerText = `₹${product.price}`;
    document.getElementById('modal-mrp').innerText = `₹${product.mrp}`;

    // Reset Quantity
    state.modalQty = 1;
    document.getElementById('modal-qty-display').innerText = state.modalQty;

    const suggestBox = document.getElementById('modal-suggestion');
    if (product.suggestion) {
        suggestBox.classList.remove('hidden');
        document.getElementById('modal-suggestion-text').innerText = product.suggestionMsg;
    } else {
        suggestBox.classList.add('hidden');
    }

    document.getElementById('add-to-cart-confirm').onclick = () => {
        addToCart(product, state.modalQty);
        closeProductModal();
        stopScanning();
        showPage('cart-screen');
    };
}

function closeProductModal() {
    document.getElementById('product-modal').classList.add('hidden');
    if (state.scanner) state.scanner.resume();
}

function updateModalQty(delta) {
    state.modalQty += delta;
    if (state.modalQty < 1) state.modalQty = 1;
    document.getElementById('modal-qty-display').innerText = state.modalQty;
}

function addToCart(product, qty = 1) {
    const existing = state.cart.find(i => String(i.id) === String(product.id));
    if (existing) existing.qty += qty;
    else state.cart.push({ ...product, qty: qty });
    updateCartBadge();
    showToast(`${product.name} (x${qty}) added`, "shopping-bag");
}

function updateCartBadge() {
    const count = state.cart.reduce((sum, i) => sum + i.qty, 0);
    const badge = document.getElementById('nav-badge');
    badge.innerText = count;
    badge.classList.toggle('hidden', count === 0);
    document.getElementById('cart-count').innerText = `${count} ITEMS`;
}

function updateDashboard() {
    const totalSpentThisSession = state.cart.reduce((s, i) => s + (i.price * i.qty), 0);
    const historyTotal = state.history.reduce((s, h) => s + h.total, 0);
    const currentBudget = state.currentUser?.budget || state.budget;
    const currentPoints = state.currentUser?.points || state.points;
    const totalRemaining = Math.max(0, currentBudget - historyTotal - totalSpentThisSession);

    document.getElementById('current-budget-display').innerText = totalRemaining.toFixed(2);
    document.getElementById('points-badge-val').innerText = currentPoints;
    document.getElementById('spent-display').innerText = (historyTotal + totalSpentThisSession).toFixed(2);

    const pct = Math.min(100, ((historyTotal + totalSpentThisSession) / currentBudget) * 100);
    const bar = document.getElementById('budget-progress-bar');
    bar.style.width = `${pct}%`;
    document.getElementById('budget-percentage').innerText = `${Math.round(pct)}%`;

    bar.className = `h-full transition-all duration-700 ${pct > 90 ? 'bg-rose-400' : 'bg-white'}`;

    // Suggestions
    const picks = Object.values(MASTER_DB).slice(0, 5);
    const container = document.getElementById('smart-picks-container');
    container.innerHTML = '';
    picks.forEach(p => {
        const el = document.createElement('div');
        el.className = "min-w-[170px] bg-slate-50 p-6 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center shadow-soft relative overflow-hidden group";
        el.innerHTML = `
            <div class="absolute top-0 right-0 w-12 h-12 bg-indigo-600 text-white rounded-bl-3xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <i data-lucide="plus" class="w-4 h-4"></i>
            </div>
            <div class="w-14 h-14 bg-white rounded-2xl flex items-center justify-center mb-5 text-indigo-600 shadow-sm">
                <i data-lucide="package" class="w-7 h-7"></i>
            </div>
            <h4 class="font-black text-[11px] truncate w-full mb-1 text-slate-900">${p.name}</h4>
            <p class="text-indigo-600 font-black text-sm tracking-tight">₹${p.price}</p>
            <button onclick="addToCart(${JSON.stringify(p).replace(/"/g, '&quot;')})" class="mt-4 text-[9px] font-black uppercase text-indigo-400 tracking-tighter hover:text-indigo-600">Quick Add</button>
        `;
        container.appendChild(el);
    });
    lucide.createIcons();
}

function renderCart() {
    const container = document.getElementById('cart-items');
    const summary = document.getElementById('cart-summary');
    const empty = document.getElementById('empty-cart');

    if (state.cart.length === 0) {
        container.innerHTML = '';
        container.appendChild(empty);
        summary.classList.add('hidden');
        return;
    }

    empty.classList.add('hidden');
    summary.classList.remove('hidden');
    container.innerHTML = '';

    let subtotal = 0;
    let total = 0;

    state.cart.forEach((item, idx) => {
        subtotal += item.mrp * item.qty;
        total += item.price * item.qty;

        const el = document.createElement('div');
        el.className = "bg-slate-50 p-5 rounded-[2.2rem] flex items-center gap-5 border border-slate-100 relative group";
        el.innerHTML = `
            <div class="w-16 h-16 bg-white rounded-2xl flex items-center justify-center text-indigo-200 shadow-sm">
                <i data-lucide="package"></i>
            </div>
            <div class="flex-1">
                <h4 class="font-black text-slate-900 text-sm tracking-tight">${item.name}</h4>
                <p class="text-xs font-black text-indigo-600 mt-0.5">₹${item.price} <span class="text-slate-300 line-through font-bold ml-1">₹${item.mrp}</span></p>
            </div>
            <div class="flex items-center gap-3 bg-white p-1 rounded-2xl shadow-sm border border-slate-100">
                <button onclick="updateQtyByIndex(${idx}, -1)" class="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-50 text-slate-400 hover:text-rose-500"><i data-lucide="minus" class="w-4 h-4"></i></button>
                <span class="font-black text-xs w-5 text-center">${item.qty}</span>
                <button onclick="updateQtyByIndex(${idx}, 1)" class="w-9 h-9 flex items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-100"><i data-lucide="plus" class="w-4 h-4"></i></button>
            </div>
        `;
        container.appendChild(el);
    });

    document.getElementById('cart-subtotal').innerText = `₹${subtotal.toFixed(2)}`;
    document.getElementById('cart-savings').innerText = `-₹${(subtotal - total).toFixed(2)}`;
    document.getElementById('cart-total').innerText = `₹${total.toFixed(2)}`;
    lucide.createIcons();
}

function updateQtyByIndex(idx, delta) {
    console.log("Updating qty for index:", idx, "delta:", delta);
    const item = state.cart[idx];
    if (item) {
        console.log("Before update:", item.qty);
        item.qty += delta;
        console.log("After update:", item.qty);
        if (item.qty <= 0) state.cart.splice(idx, 1);
    } else {
        console.error("Item not found at index:", idx);
    }
    renderCart();
    updateCartBadge();
    updateDashboard();
    // FIX: Force icon refresh after DOM update completes
    requestAnimationFrame(() => lucide.createIcons());
}

function generateCheckoutQR() {
    const total = state.cart.reduce((s, i) => s + (i.price * i.qty), 0);
    const count = state.cart.reduce((s, i) => s + i.qty, 0);

    document.getElementById('qr-total').innerText = `₹${total.toFixed(2)}`;
    document.getElementById('qr-count-val').innerText = count;

    const payload = {
        type: 'SCART_CART',
        id: `TX-${Math.floor(Math.random() * 90000) + 10000}`,
        items: state.cart.map(i => ({ name: i.name, price: i.price, qty: i.qty, category: i.category })),
        total: total,
        ts: Date.now()
    };

    const qrContainer = document.getElementById('qr-code-canvas');
    qrContainer.innerHTML = '';
    new QRCode(qrContainer, {
        text: JSON.stringify(payload),
        width: 200,
        height: 200,
        colorDark: "#0f172a",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
    });

    showPage('checkout-qr');
}

async function completePaymentSim() {
    const total = state.cart.reduce((s, i) => s + (i.price * i.qty), 0);
    const savings = state.cart.reduce((s, i) => s + ((i.mrp - i.price) * i.qty), 0);

    const tx = {
        id: Math.floor(Math.random() * 9000) + 1000,
        date: new Date().toISOString(),
        total: total,
        savings: savings,
        items: state.cart.map(i => ({ ...i })) // deep copy
    };

    state.history.push(tx); // Optimistic UI update
    state.points += Math.floor(total / 10);

    if (state.currentUser) {
        try {
            // 1. Add to Order History
            await addDoc(collection(db, "users", state.currentUser.email, "orders"), tx);
            // 2. Update Points/Budget
            await saveUserData();
        } catch (e) {
            console.error("Checkout Error", e);
            showToast("Saved locally (Offline)", "wifi-off");
        }
    } else {
        localStorage.setItem('scart_history', JSON.stringify(state.history));
        localStorage.setItem('scart_points', state.points);
    }

    state.cart = [];
    updateCartBadge();
    showToast("Payment Successful! Points earned.", "check-circle");
    setTimeout(() => showPage('customer-dashboard'), 500);
}

function handleCashierVerify(data) {
    document.getElementById('cashier-result').classList.remove('hidden');
    document.getElementById('cashier-tx-id').innerText = data.id;
    document.getElementById('cashier-total').innerText = `₹${data.total.toFixed(2)}`;

    const list = document.getElementById('cashier-items-list');
    list.innerHTML = '';
    data.items.forEach(i => {
        const row = document.createElement('div');
        row.className = "flex justify-between items-center text-sm bg-slate-50 p-3 rounded-2xl";
        row.innerHTML = `
            <span class="font-black text-slate-700">${i.qty}x ${i.name}</span>
            <span class="font-black text-indigo-600">₹${(i.price * i.qty).toFixed(0)}</span>
        `;
        list.appendChild(row);
    });
    showToast("Cart Verified", "check-square");
}

function confirmBill() {
    showToast("Bill marked as Paid", "credit-card");
    document.getElementById('cashier-result').classList.add('hidden');
}

function renderHistory() {
    const list = document.getElementById('history-list');
    const bars = document.getElementById('analytics-bars');
    list.innerHTML = '';

    if (state.history.length === 0) return;

    state.history.slice().reverse().forEach(h => {
        const el = document.createElement('div');
        el.className = "bg-slate-50 p-6 rounded-[2.2rem] flex justify-between items-center border border-slate-100";
        el.innerHTML = `
            <div>
                <p class="font-black text-slate-900 tracking-tight text-sm">Order #${h.id}</p>
                <p class="text-[9px] text-slate-400 font-black uppercase tracking-widest mt-1">${new Date(h.date).toLocaleDateString()}</p>
            </div>
            <div class="text-right">
                <p class="text-indigo-600 font-black text-lg tracking-tighter">₹${h.total.toFixed(0)}</p>
                <p class="text-[9px] text-emerald-500 font-black uppercase">Saved ₹${h.savings.toFixed(0)}</p>
            </div>
        `;
        list.appendChild(el);
    });

    const cats = {};
    state.history.forEach(h => {
        h.items.forEach(i => { cats[i.category] = (cats[i.category] || 0) + (i.price * i.qty); });
    });

    bars.innerHTML = '';
    const max = Math.max(...Object.values(cats), 1);
    Object.entries(cats).forEach(([cat, val]) => {
        const pct = (val / max) * 100;
        bars.innerHTML += `
            <div class="space-y-2">
                <div class="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                    <span>${cat}</span>
                    <span class="text-slate-900">₹${val.toFixed(0)}</span>
                </div>
                <div class="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                    <div class="bg-indigo-600 h-full rounded-full transition-all duration-1000" style="width: ${pct}%"></div>
                </div>
            </div>
        `;
    });
}

function saveBudget() {
    const val = parseFloat(document.getElementById('budget-input').value || document.getElementById('edit-budget-input').value);
    state.budget = val;

    if (state.currentUser) {
        state.currentUser.budget = val;
        saveUserData();
    } else {
        localStorage.setItem('scart_budget', val);
    }

    showToast("Budget settings updated", "sliders");
    updateDashboard();
    goBack();
}

// Service Worker Registration
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js')
            .then(registration => console.log('SW registered: ', registration))
            .catch(error => console.log('SW registration failed: ', error));
    });
}

// Ensure global access for HTML onclick events
window.handleSignup = handleSignup;
window.handleLogin = handleLogin;
window.handleLogout = handleLogout;
window.showPage = showPage;
window.goBack = goBack;
window.showToast = showToast;
window.setMode = setMode;
window.selectStore = selectStore;
window.startScanning = startScanning;
window.stopScanning = stopScanning;
window.manualScan = manualScan;
window.showProductModal = showProductModal;
window.closeProductModal = closeProductModal;
window.updateModalQty = updateModalQty;
window.addToCart = addToCart;
window.updateQtyByIndex = updateQtyByIndex;
window.generateCheckoutQR = generateCheckoutQR;
window.completePaymentSim = completePaymentSim;
window.handleCashierVerify = handleCashierVerify;
window.confirmBill = confirmBill;
window.saveBudget = saveBudget;
window.toggleFlash = () => showToast("Flash not available", "zap-off"); // Stub

window.onload = init;
