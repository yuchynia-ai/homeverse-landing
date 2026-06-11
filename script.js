const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".site-nav");
const navigationLinks = document.querySelectorAll(".site-nav a");
const signupForm = document.querySelector("#signup-form");
const successMessage = document.querySelector(".form-success");
const roomOptions = document.querySelectorAll(".room-option");
const roomCount = document.querySelector("#room-count");
const roomCountLabel = document.querySelector("#room-count-label");
const selectorCount = document.querySelector("#selector-count");

function setMenu(open) {
  navigation.classList.toggle("open", open);
  menuButton.classList.toggle("active", open);
  menuButton.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("menu-open", open);
}

menuButton.addEventListener("click", () => {
  setMenu(!navigation.classList.contains("open"));
});

navigationLinks.forEach((link) => {
  link.addEventListener("click", () => setMenu(false));
});

roomOptions.forEach((option) => {
  option.addEventListener("click", () => {
    const selected = option.classList.toggle("selected");
    option.setAttribute("aria-pressed", String(selected));

    const count = document.querySelectorAll(".room-option.selected").length;
    roomCount.textContent = count;
    selectorCount.textContent = count;
    roomCountLabel.textContent = count === 1 ? " room added" : " rooms added";
  });
});

signupForm.addEventListener("submit", (event) => {
  event.preventDefault();

  if (!signupForm.checkValidity()) {
    signupForm.reportValidity();
    return;
  }

  const submission = Object.fromEntries(new FormData(signupForm));
  const existingSubmissions = JSON.parse(localStorage.getItem("homeversePilot") || "[]");
  existingSubmissions.push({
    ...submission,
    submittedAt: new Date().toISOString()
  });
  localStorage.setItem("homeversePilot", JSON.stringify(existingSubmissions));

  signupForm.reset();
  successMessage.classList.add("visible");
});
