(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('usdhook-test-connection-btn');
    var statusEl = document.getElementById('usdhook-test-connection-status');
    if (!btn || !statusEl || !window.usdhookAdminCfg) {
      return;
    }

    btn.addEventListener('click', function () {
      var urlInput = document.getElementById('woocommerce_usdhook_gateway_url');
      var keyInput = document.getElementById('woocommerce_usdhook_api_key');
      var secInput = document.getElementById('woocommerce_usdhook_api_secret');

      btn.disabled = true;
      statusEl.style.color = '#646970';
      statusEl.textContent = window.usdhookAdminCfg.i18n.testing;

      var formData = new FormData();
      formData.append('action', 'usdhook_test_connection');
      formData.append('nonce', window.usdhookAdminCfg.nonce);
      formData.append('gateway_url', urlInput ? urlInput.value.trim() : '');
      formData.append('api_key', keyInput ? keyInput.value.trim() : '');
      formData.append('api_secret', secInput ? secInput.value.trim() : '');

      fetch(window.usdhookAdminCfg.ajaxUrl, {
        method: 'POST',
        credentials: 'same-origin',
        body: formData
      })
        .then(function (resp) {
          return resp.json();
        })
        .then(function (res) {
          if (!res || !res.success) {
            var errMsg = (res && res.data && res.data.message) ? res.data.message : 'Unknown error';
            statusEl.style.color = '#b32d2e';
            statusEl.textContent = window.usdhookAdminCfg.i18n.error + errMsg;
            return;
          }
          var d = res.data || {};
          var channels = Array.isArray(d.channels) ? d.channels : [];
          if (channels.length === 0) {
            statusEl.style.color = '#996800';
            statusEl.textContent = window.usdhookAdminCfg.i18n.noChannels;
            return;
          }
          statusEl.style.color = '#007017';
          statusEl.textContent = 'Connected to "' + (d.project_name || 'Project') + '" — Enabled channels: ' + channels.join(', ');
        })
        .catch(function (err) {
          statusEl.style.color = '#b32d2e';
          statusEl.textContent = window.usdhookAdminCfg.i18n.error + (err && err.message ? err.message : 'Network error');
        })
        .finally(function () {
          btn.disabled = false;
        });
    });
  });
})();
