(() => {
  "use strict";
  const $ = (s, root = document) => root.querySelector(s);
  const dbConfig = window.P3D_SUPABASE;
  const db = window.supabase && dbConfig ? window.supabase.createClient(dbConfig.url, dbConfig.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "forma3d-auth" } }) : null;
  const money = value => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(value) ? value : 0);
  const safeUrl = value => { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } };
  let products = [], currentAdmin = null, editId = null, settings = { brand: "Porto Franco Online", social: ["", ""] };
  function toast(message) { const old = $(".toast"); if (old) old.remove(); const el = document.createElement("div"); el.className = "toast"; el.textContent = message; document.body.append(el); setTimeout(() => el.remove(), 3200); }
  async function persistCatalog(next) {
    if (!currentAdmin || !db) { toast("Entre na área administrativa para publicar peças."); return false; }
    const { error } = await db.from(dbConfig.table).upsert({ id: "catalogo", data: { items: next } });
    if (error) { toast("Não foi possível salvar no catálogo. Confira seu acesso."); return false; }
    products = next; renderProducts(); return true;
  }
  function renderProducts() {
    const term = $("#catalog-search").value.trim().toLocaleLowerCase("pt-BR"), sort = $("#catalog-sort").value;
    const list = products.filter(p => `${p.name} ${p.description || ""} ${p.category || ""}`.toLocaleLowerCase("pt-BR").includes(term));
    if (sort === "name") list.sort((a,b) => a.name.localeCompare(b.name,"pt-BR"));
    if (sort === "price") list.sort((a,b) => a.price-b.price);
    if (sort === "recent") list.sort((a,b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    const grid = $("#product-grid"); grid.replaceChildren();
    list.forEach(item => {
      const card = document.createElement("article"); card.className = "product-card reveal is-visible";
      const imageWrap = document.createElement("div"); imageWrap.className = "product-image";
      if (safeUrl(item.image)) { const img = document.createElement("img"); img.src = safeUrl(item.image); img.alt = item.name; img.loading = "lazy"; img.onerror = () => { img.remove(); const placeholder = document.createElement("div"); placeholder.className = "product-placeholder"; placeholder.textContent = "◇"; imageWrap.append(placeholder); }; imageWrap.append(img); }
      else { const placeholder = document.createElement("div"); placeholder.className = "product-placeholder"; placeholder.textContent = "◇"; imageWrap.append(placeholder); }
      if (item.category) { const badge = document.createElement("span"); badge.className = "product-category"; badge.textContent = item.category; imageWrap.append(badge); }
      if (currentAdmin) {
        const edit = document.createElement("button"); edit.className = "product-edit"; edit.type = "button"; edit.textContent = "Editar"; edit.addEventListener("click", () => fillProductForm(item));
        const del = document.createElement("button"); del.className = "product-delete"; del.type = "button"; del.textContent = "×"; del.setAttribute("aria-label", `Excluir ${item.name}`); del.addEventListener("click", async () => { if (await persistCatalog(products.filter(p => p.id !== item.id))) toast("Peça removida da vitrine."); }); imageWrap.append(edit, del);
      }
      const info = document.createElement("div"); info.className = "product-info";
      const title = document.createElement("h3"); title.textContent = item.name;
      const desc = document.createElement("p"); desc.textContent = item.description || "Peça produzida em impressão 3D.";
      const meta = document.createElement("div"); meta.className = "product-meta"; const label = document.createElement("span"); label.innerHTML = "<small>VALOR</small>"; const price = document.createElement("strong"); price.textContent = money(item.price); label.append(price); const note = document.createElement("small"); note.textContent = "PEÇA 3D"; meta.append(label, note); info.append(title, desc, meta); card.append(imageWrap, info); grid.append(card);
    });
    $("#empty-catalog").hidden = list.length > 0 || (products.length > 0 && term.length > 0);
    if (!list.length && products.length) { const noResults = document.createElement("div"); noResults.className = "empty-state"; noResults.textContent = "Nenhuma peça encontrada com esse nome."; grid.append(noResults); }
  }
  function fillProductForm(item) { editId = item.id; $("#product-name").value = item.name || ""; $("#product-description").value = item.description || ""; $("#product-price").value = item.price; $("#product-category").value = item.category || ""; $("#product-image").value = item.image || ""; $("#product-submit").textContent = "Salvar alterações ↗"; $("#product-name").focus(); }
  function resetProductForm() { editId = null; $("#product-form").reset(); $("#product-submit").textContent = "Publicar peça +"; }
  async function loadData() {
    if (!db) return;
    const { data: { session } } = await db.auth.getSession();
    if (session?.user) await checkAdmin(session.user);
    const { data, error } = await db.from(dbConfig.table).select("id,data").in("id", ["catalogo", "configuracoes"]);
    if (error) throw error;
    const docs = Object.fromEntries((data || []).map(row => [row.id, row.data]));
    products = Array.isArray(docs.catalogo?.items) ? docs.catalogo.items.filter(p => p && typeof p.id === "string" && typeof p.name === "string" && Number.isFinite(p.price) && p.price >= 0 && p.price < 10000000).slice(0, 300) : [];
    if (docs.configuracoes && typeof docs.configuracoes.brand === "string") settings = docs.configuracoes;
    renderProducts(); renderSettings(); applyAccess();
  }
  async function checkAdmin(user) { if (!user || !db) { currentAdmin = null; return false; } const { data, error } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle(); currentAdmin = !error && data?.role === "admin" ? { id: user.id, email: user.email || "" } : null; return !!currentAdmin; }
  function applyAccess() { const admin = !!currentAdmin; $("#admin-login-fields").hidden = admin; $("#admin-editor").hidden = !admin; $("#admin-signout").hidden = !admin; $("#admin-auth-status").textContent = admin ? `Conectado como ${currentAdmin.email}.` : "Entre com uma conta Supabase que tenha papel de administrador."; renderProducts(); }
  function renderSettings() { $("#brand-name").value = settings.brand || "Porto Franco Online"; $("#social-one").value = settings.social?.[0] || ""; $("#social-two").value = settings.social?.[1] || ""; }
  function num(id) { const n = Number($("#"+id).value); return Number.isFinite(n) ? n : 0; }
  function calculate(event) {
    if (event) event.preventDefault();
    const v = { grams:num("grams"), hours:num("hours"), spool:num("spool-price"), watts:num("watts"), energy:num("energy-rate"), machine:num("machine-rate"), labor:num("labor"), extras:num("extras"), waste:num("waste")/100, fees:num("fees")/100, margin:num("margin")/100 };
    if (v.grams<=0 || v.hours<=0 || v.waste>=1 || v.fees+v.margin>=.95) { toast("Confira os dados. Taxas e margem somadas devem ficar abaixo de 95%."); return; }
    const material=v.grams*v.spool/1000, energy=v.watts*v.hours/1000*v.energy, machine=v.hours*v.machine, direct=material+energy+machine+v.labor+v.extras, cost=direct/(1-v.waste), price=cost/(1-v.fees-v.margin);
    [["material-cost",material],["energy-cost",energy],["machine-cost",machine],["labor-cost",v.labor+v.extras],["waste-cost",cost-direct],["total-cost",cost],["fee-cost",price*v.fees],["profit-cost",price*v.margin]].forEach(([id,val])=>$("#"+id).textContent=money(val)); $("#price-output").textContent=money(price);
  }
  $("#product-form").addEventListener("submit", async event => {
    event.preventDefault(); if (!currentAdmin) return toast("Entre na área administrativa.");
    const name=$("#product-name").value.trim(), description=$("#product-description").value.trim(), price=Number($("#product-price").value), category=$("#product-category").value.trim(), image=safeUrl($("#product-image").value.trim());
    if (!name || !Number.isFinite(price) || price<=0) return toast("Informe o nome e um valor válido."); if ($("#product-image").value.trim() && !image) return toast("A imagem precisa usar um endereço HTTPS ou HTTP válido.");
    const base={id:editId || crypto.randomUUID(),name,description,price,category,image,createdAt:editId ? products.find(p=>p.id===editId)?.createdAt || new Date().toISOString() : new Date().toISOString()};
    const next=editId ? products.map(p=>p.id===editId?base:p) : [base,...products]; if (next.length>300) return toast("O limite de 300 peças foi atingido.");
    if (await persistCatalog(next)) { resetProductForm(); toast(editId ? "Peça atualizada na vitrine." : "Peça publicada na vitrine."); }
  });
  $("#catalog-search").addEventListener("input",renderProducts); $("#catalog-sort").addEventListener("change",renderProducts);
  $("#calc-form").addEventListener("submit",calculate); $("#calc-form").addEventListener("input",calculate); $("#margin").addEventListener("input",()=>{ $("#margin-value").textContent=`${$("#margin").value}%`; calculate(); });
  const calcDialog=$("#calculator-dialog"), adminDialog=$("#admin-dialog"); $("#open-calculator").addEventListener("click",()=>{calcDialog.showModal();calculate();}); $("#close-calculator").addEventListener("click",()=>calcDialog.close()); $("#admin-form .dialog-close").addEventListener("click",()=>adminDialog.close()); $("#open-admin").addEventListener("click",()=>{renderSettings();applyAccess();adminDialog.showModal();}); document.querySelectorAll("dialog").forEach(dialog=>dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();}));
  $("#admin-signin").addEventListener("click",async()=>{const email=$("#admin-email").value.trim(),password=$("#admin-password").value;if(!email||!password||!db)return toast("Informe e-mail e senha da conta Supabase.");const {data,error}=await db.auth.signInWithPassword({email,password});if(error||!await checkAdmin(data?.user)){await db.auth.signOut();currentAdmin=null;applyAccess();return toast("A conta não tem papel de administrador ou os dados não conferem.");}$("#admin-password").value="";applyAccess();await loadData();toast("Área administrativa conectada.");});
  $("#admin-signout").addEventListener("click",async()=>{await db?.auth.signOut();currentAdmin=null;applyAccess();resetProductForm();});
  $("#save-settings").addEventListener("click",async()=>{if(!currentAdmin)return toast("Entre com uma conta administradora.");const brand=$("#brand-name").value.trim().slice(0,60)||"Porto Franco Online",social=[$("#social-one").value.trim(),$("#social-two").value.trim()];if(social.some(url=>url&&!safeUrl(url)))return toast("Use links de redes sociais válidos.");const next={brand,social};const {error}=await db.from(dbConfig.table).upsert({id:"configuracoes",data:next});if(error)return toast("Não foi possível salvar as configurações.");settings=next;toast("Configurações atualizadas.");});
  $("#year").textContent=String(new Date().getFullYear()); renderProducts(); calculate(); applyAccess(); loadData().catch(()=>toast("Não foi possível carregar o catálogo compartilhado."));
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) { const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add("is-visible");observer.unobserve(entry.target);}}),{threshold:.12}); document.querySelectorAll(".section,.about,.marquee").forEach(el=>{el.classList.add("reveal");observer.observe(el);}); }
})();
