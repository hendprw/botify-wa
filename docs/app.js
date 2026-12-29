
document.querySelectorAll('pre').forEach(p=>{const b=document.createElement('button');b.textContent='Copy';b.onclick=()=>navigator.clipboard.writeText(p.querySelector('code').innerText).then(()=>{b.textContent='Copied';setTimeout(()=>b.textContent='Copy',1200)});p.appendChild(b)});
const side=document.querySelector('aside');
if(side){const links=[...side.querySelectorAll('a')],secs=[...document.querySelectorAll('section')];
document.querySelector('.menu').onclick=()=>side.classList.toggle('open');
links.forEach(a=>a.onclick=()=>side.classList.remove('open'));
const spy=()=>{let c=secs[0];secs.forEach(s=>{if(s.getBoundingClientRect().top<120)c=s});links.forEach(a=>a.classList.toggle('on',a.hash==='#'+c.id))};addEventListener('scroll',spy,{passive:true});spy();
side.querySelector('input').oninput=e=>{const q=e.target.value.toLowerCase();links.forEach(a=>a.style.display=document.getElementById(a.hash.slice(1)).textContent.toLowerCase().includes(q)?'':'none')}}
