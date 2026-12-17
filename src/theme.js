"use strict";

// Run in the document head so the first paint uses the saved palette.
(() => {
  const key="multiview.theme.v1";
  const root=document.documentElement;
  let button;
  function apply(value) {
    const light=value==="light";
    root.dataset.theme=light ? "light" : "dark";
    if (!button) return;
    button.title=light ? "Включить тёмную тему" : "Включить светлую тему";
    button.setAttribute("aria-label",button.title);
    button.querySelector("use").setAttribute("href",light ? "#i-moon" : "#i-sun");
  }
  let saved;
  try { saved=localStorage.getItem(key); } catch { /* Storage can be disabled. */ }
  apply(saved);
  document.addEventListener("DOMContentLoaded",()=>{
    button=document.getElementById("theme");
    apply(root.dataset.theme);
    button.addEventListener("click",()=>{
      apply(root.dataset.theme==="light" ? "dark" : "light");
      try { localStorage.setItem(key,root.dataset.theme); } catch { /* Keep the choice in this tab. */ }
    });
  });
  window.addEventListener("storage",event=>{
    if (event.key===key || event.key===null) apply(event.newValue);
  });
})();
