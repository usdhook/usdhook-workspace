(function () {
  'use strict';

  if (!window.wc || !window.wc.wcBlocksRegistry || !window.wc.wcSettings || !window.wp || !window.wp.element) {
    return;
  }

  var registerPaymentMethod = window.wc.wcBlocksRegistry.registerPaymentMethod;
  var getSetting = window.wc.wcSettings.getSetting;
  var createElement = window.wp.element.createElement;
  var decodeEntities = window.wp.htmlEntities ? window.wp.htmlEntities.decodeEntities : function (s) { return s; };

  var settings = getSetting('usdhook_data', {});
  var titleText = decodeEntities(settings.title || 'USDT / USDC (Crypto)');
  var descriptionText = decodeEntities(settings.description || '');
  var iconUrl = settings.icon || '';

  var Label = function (props) {
    var PaymentMethodLabel = props && props.components ? props.components.PaymentMethodLabel : null;
    var labelNode = PaymentMethodLabel
      ? createElement(PaymentMethodLabel, { text: titleText })
      : createElement('span', null, titleText);

    if (!iconUrl) {
      return labelNode;
    }

    return createElement(
      'span',
      {
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          width: '100%'
        }
      },
      labelNode,
      createElement('img', {
        src: iconUrl,
        alt: 'USDT / USDC',
        style: { height: '22px', width: 'auto', marginLeft: 'auto' }
      })
    );
  };

  var Content = function () {
    return createElement(
      'div',
      { style: { lineHeight: '1.5' } },
      descriptionText
    );
  };

  registerPaymentMethod({
    name: 'usdhook',
    label: createElement(Label, null),
    content: createElement(Content, null),
    edit: createElement(Content, null),
    canMakePayment: function () {
      return true;
    },
    ariaLabel: titleText,
    supports: {
      features: Array.isArray(settings.supports) ? settings.supports : ['products']
    }
  });
})();
