"use strict";

function createTools({view,colors,getLayout,applyLayout,render,save,notice,control}) {
  const get=id=>document.getElementById(id);
  const edit=get("edit"), presets=get("presets");
  const input=get("nickname"), presetName=get("presetName");
  const form=get("savePreset"), problem=form.querySelector(".problem");
  const swatches=get("swatches");
  let editing;

  for (const button of document.querySelectorAll(".watch .dismiss")) {
    button.onclick=()=>button.closest("dialog").close();
  }
  const names=["Без цвета","Фиолетовый","Голубой","Мятный","Жёлтый","Оранжевый","Розовый"];
  ["",...colors].forEach((value,i)=>{
    const radio=document.createElement("input");
    radio.type="radio";
    radio.name="tint";
    radio.value=value;
    radio.title=names[i];
    radio.setAttribute("aria-label",radio.title);
    if (value) radio.style.setProperty("--tint",value);
    swatches.append(radio);
  });

  function openEditor(c) {
    editing=c;
    input.placeholder=c.name;
    input.value=view.name(c)===c.name ? "" : view.name(c);
    get("editForm").elements.tint.value=view.color(c);
    edit.showModal();
    input.focus();
    input.select();
  }
  get("resetLabel").onclick=()=>{
    input.value="";
    swatches.firstElementChild.checked=true;
    input.focus();
  };
  get("editForm").onsubmit=e=>{
    e.preventDefault();
    view.rename(editing,input.value,e.target.elements.tint.value);
    edit.close();
    render();
  };

  function showPresets() {
    const {channels,mode,zoomed}=getLayout();
    const count=channels.length;
    const modeTitle=key=>document.querySelector('#modes [data-mode="'+key+'"]').getAttribute("aria-label");
    form.hidden=!count || zoomed;
    get("presetHint").textContent=zoomed ? "Вернитесь к общей раскладке, чтобы сохранить её." :
      count ? modeTitle(mode)+" · "+count+" ок. Шаблон сохранит позиции без ссылок. Для него нужно столько же окон." :
        "Откройте трансляции, чтобы сохранить или применить раскладку.";
    const list=get("presetList");
    list.replaceChildren();
    for (const item of view.presets()) {
      const row=document.createElement("div");
      const apply=document.createElement("button");
      const title=document.createElement("span");
      const info=document.createElement("small");
      title.className="ell";
      title.textContent=item.name;
      info.textContent=modeTitle(item.mode)+" · "+item.order.length+" ок.";
      apply.append(title,info);
      apply.disabled=count!==item.order.length;
      apply.title=apply.disabled ? "Откройте столько окон — "+item.order.length : "Применить — "+item.name;
      apply.onclick=()=>{
        const layout=view.resolve(item.name,getLayout().channels);
        if (!layout) return;
        presets.close();
        applyLayout(layout);
      };
      const remove=control("close","Удалить — "+item.name,()=>{
        if (!confirm("Удалить раскладку «"+item.name+"»?")) return;
        view.deletePreset(item.name);
        save();
        showPresets();
      });
      row.append(apply,remove);
      list.append(row);
    }
  }
  get("templates").onclick=()=>{
    problem.hidden=true;
    presetName.value="";
    showPresets();
    presets.showModal();
    if (!form.hidden) presetName.focus();
  };
  presetName.oninput=()=>problem.hidden=true;
  form.onsubmit=e=>{
    e.preventDefault();
    const {channels,mode,rects}=getLayout();
    const name=presetName.value.trim();
    if (!view.capture(name,mode,channels,rects)) {
      problem.textContent=name ? "Выберите другое название раскладки." : "Введите название раскладки.";
      problem.hidden=false;
      return;
    }
    save();
    presets.close();
    notice("Раскладка «"+name+"» сохранена");
  };
  return {openEditor};
}
