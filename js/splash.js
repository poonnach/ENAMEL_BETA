/* ENAMEL splash: plays each time the app opens, tap to skip (?nosplash turns it off) */
(function () {
  var s = document.getElementById('splash');
  if (!s) return;
  var seen = /[?&]nosplash/.test(location.search);
  try { if (localStorage.getItem('enamel-nosplash') === '1' && !/[?&]splash/.test(location.search)) seen = true; } catch (e) {}
  function done() { if (s && s.parentNode) s.parentNode.removeChild(s); s = null; document.documentElement.classList.remove('splashing'); }
  if (seen) { done(); return; }
  document.documentElement.classList.add('splashing');
  var img = s.querySelector('.ena-pup');
  var started = false;
  function go() { if (started || !s) return; started = true; s.classList.add('go'); }
  if (img && img.decode) { img.decode().then(go, go); } else { go(); }
  setTimeout(go, 700);
  s.addEventListener('animationend', function (e) { if (e.target === s) done(); });
  s.addEventListener('click', function () { if (!s) return; s.classList.add('skip'); setTimeout(done, 260); });
  setTimeout(done, 4000);
})();
