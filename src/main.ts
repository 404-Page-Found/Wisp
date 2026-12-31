import "./styles.css";

const mascotFiles = import.meta.glob<string>("../assets/mascot/*.png", {
  eager: true,
  import: "default",
  query: "?url",
});
const mascot = document.querySelector<HTMLImageElement>("#mascot");
const status = document.querySelector<HTMLElement>("#status");
const swatches = document.querySelectorAll<HTMLButtonElement>(".color-swatch");

swatches.forEach((swatch) => {
  swatch.addEventListener("click", () => {
    const color = swatch.dataset.color;
    const imageUrl = color ? mascotFiles[`../assets/mascot/${color}.png`] : undefined;
    if (!color || !imageUrl || !mascot || !status) return;

    mascot.src = imageUrl;
    mascot.alt = `${color[0].toUpperCase()}${color.slice(1)} Wisp mascot`;
    status.textContent = `${color[0].toUpperCase()}${color.slice(1)} Wisp is here.`;

    swatches.forEach((item) => {
      const selected = item === swatch;
      item.classList.toggle("is-selected", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
  });
});
