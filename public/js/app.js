// public/js/app.js - tiny helpers, no libraries
(function () {
  // 1. Confirmation modal for forms that carry data-confirm="message"
  var modal = document.getElementById('confirm-modal');
  var text = document.getElementById('confirm-text');
  var pending = null;

  document.addEventListener('submit', function (e) {
    var form = e.target;
    var msg = form.getAttribute && form.getAttribute('data-confirm');
    if (!msg || form.dataset.confirmed === '1') return;
    e.preventDefault();
    pending = form;
    text.textContent = msg;
    modal.hidden = false;
    document.getElementById('confirm-yes').focus();
  });
  function close() { modal.hidden = true; pending = null; }
  document.getElementById('confirm-no').addEventListener('click', close);
  document.getElementById('confirm-yes').addEventListener('click', function () {
    if (pending) { pending.dataset.confirmed = '1'; pending.submit(); }
    close();
  });
  modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });

  // 2. Fade out flash toasts after 6 seconds
  var toast = document.querySelector('.toast');
  if (toast) setTimeout(function () { toast.classList.add('toast-hide'); }, 6000);
})();
