const products = window.HOMEVERSE_PRODUCTS || [];
const roomStep = document.querySelector("#room-step");
const deckStep = document.querySelector("#deck-step");
const completeStep = document.querySelector("#complete-step");
const card = document.querySelector("#product-card");
const stamp = document.querySelector("#gesture-stamp");
const drawer = document.querySelector("#liked-drawer");
const cartCount = document.querySelector("#cart-count");
const likedList = document.querySelector("#liked-list");

let activeRoom = "";
let queue = [];
let index = 0;
let pointerStart = null;
let dragging = false;
let likedIds = new Set(JSON.parse(localStorage.getItem("homeverseLiked") || "[]"));

function formatPrice(value) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "CNY",
    maximumFractionDigits: 0
  }).format(value);
}

function renderLiked() {
  const likedProducts = products.filter((product) => likedIds.has(product.id));
  cartCount.textContent = likedProducts.length;
  likedList.innerHTML = likedProducts.length
    ? likedProducts.map((product) => `
      <article class="liked-item">
        <img src="${product.image}" alt="">
        <div><strong>${product.name}</strong><span>${formatPrice(product.priceCny)} supplier price</span></div>
        <button type="button" data-remove="${product.id}" aria-label="Remove ${product.name}">&times;</button>
      </article>
    `).join("")
    : '<p class="liked-empty">Furniture you swipe down on will appear here.</p>';
}

function showRoomPicker() {
  roomStep.hidden = false;
  deckStep.hidden = true;
  completeStep.hidden = true;
}

function startRoom(room) {
  activeRoom = room;
  queue = products.filter((product) => room === "All" || product.room === room);
  index = 0;
  roomStep.hidden = true;
  completeStep.hidden = true;
  deckStep.hidden = false;
  document.querySelector("#room-name").textContent = room === "All" ? "Whole home" : room;
  renderCard();
}

function renderCard() {
  const product = queue[index];
  if (!product) {
    deckStep.hidden = true;
    completeStep.hidden = false;
    const roomLabel = activeRoom === "All" ? "whole-home" : activeRoom.toLowerCase();
    document.querySelector("#complete-copy").textContent =
      `You reviewed ${queue.length} ${roomLabel} pieces and liked ${queue.filter((item) => likedIds.has(item.id)).length}.`;
    return;
  }

  card.classList.remove("animating");
  card.style.transform = "";
  card.style.opacity = "1";
  stamp.className = "gesture-stamp";
  stamp.style.opacity = "0";
  document.querySelector("#product-image").src = product.image;
  document.querySelector("#product-image").alt = product.name;
  document.querySelector("#product-category").textContent = product.category;
  document.querySelector("#product-lead").textContent = product.leadTime;
  document.querySelector("#product-name").textContent = product.name;
  document.querySelector("#product-material").textContent = product.material;
  document.querySelector("#product-detail").textContent = product.materialDetail;
  document.querySelector("#product-size").textContent = product.dimensions;
  document.querySelector("#product-colour").textContent = product.colour;
  document.querySelector("#progress-label").textContent = `${index + 1} of ${queue.length}`;
  document.querySelector("#progress-bar").style.width = `${((index + 1) / queue.length) * 100}%`;
}

function actionLabel(action) {
  if (action === "like") return "Like it";
  if (action === "dislike") return "Not for me";
  return "No feeling";
}

function inferAction(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 35) return "neutral";
  if (dy > 35) return "like";
  if (dy < -35) return "dislike";
  return "";
}

function takeAction(action) {
  const product = queue[index];
  if (!product || card.classList.contains("animating")) return;

  if (action === "like") {
    likedIds.add(product.id);
    localStorage.setItem("homeverseLiked", JSON.stringify([...likedIds]));
    renderLiked();
  }

  const exit = action === "like"
    ? "translateY(120vh) rotate(4deg)"
    : action === "dislike"
      ? "translateY(-120vh) rotate(-4deg)"
      : "translateX(120vw) rotate(8deg)";

  stamp.textContent = actionLabel(action);
  stamp.className = `gesture-stamp ${action}`;
  stamp.style.opacity = "1";
  card.classList.add("animating");
  requestAnimationFrame(() => {
    card.style.transform = exit;
    card.style.opacity = "0";
  });
  window.setTimeout(() => {
    index += 1;
    renderCard();
  }, 290);
}

document.querySelector("#room-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-room]");
  if (button) startRoom(button.dataset.room);
});

document.querySelector("#change-room").addEventListener("click", showRoomPicker);
document.querySelector("#try-another").addEventListener("click", showRoomPicker);
document.querySelector("#view-liked").addEventListener("click", () => drawer.classList.add("open"));
document.querySelector("#cart-button").addEventListener("click", () => drawer.classList.add("open"));

document.querySelectorAll("[data-close-drawer]").forEach((element) => {
  element.addEventListener("click", () => drawer.classList.remove("open"));
});

document.querySelector(".gesture-guide").addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (button) takeAction(button.dataset.action);
});

likedList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove]");
  if (!button) return;
  likedIds.delete(button.dataset.remove);
  localStorage.setItem("homeverseLiked", JSON.stringify([...likedIds]));
  renderLiked();
});

card.addEventListener("pointerdown", (event) => {
  if (card.classList.contains("animating")) return;
  pointerStart = { x: event.clientX, y: event.clientY };
  dragging = true;
  card.setPointerCapture(event.pointerId);
});

card.addEventListener("pointermove", (event) => {
  if (!dragging || !pointerStart) return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  const action = inferAction(dx, dy);
  card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * 0.018}deg)`;
  stamp.textContent = action ? actionLabel(action) : "";
  stamp.className = action ? `gesture-stamp ${action}` : "gesture-stamp";
  stamp.style.opacity = action ? String(Math.min(1, (Math.max(Math.abs(dx), Math.abs(dy)) - 25) / 70)) : "0";
});

card.addEventListener("pointerup", (event) => {
  if (!dragging || !pointerStart) return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  const action = inferAction(dx, dy);
  dragging = false;
  pointerStart = null;

  if (action && Math.max(Math.abs(dx), Math.abs(dy)) > 90) {
    takeAction(action);
  } else {
    card.classList.add("animating");
    card.style.transform = "";
    stamp.style.opacity = "0";
    window.setTimeout(() => card.classList.remove("animating"), 290);
  }
});

card.addEventListener("pointercancel", () => {
  dragging = false;
  pointerStart = null;
  card.style.transform = "";
  stamp.style.opacity = "0";
});

renderLiked();
