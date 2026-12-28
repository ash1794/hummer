mergeInto(LibraryManager.library, {
  CampusCompact: function() {
    // Alternate shells may supply only Unity's canvas and loader.
    if (typeof window.hummerCompactRenderer === 'boolean') return window.hummerCompactRenderer ? 1 : 0;
    return (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
      window.matchMedia('(pointer: coarse)').matches) ? 1 : 0;
  },
  CampusEvent: function(name, mode, count) {
    try {
      if (window.hummerEvent) window.hummerEvent(UTF8ToString(name), UTF8ToString(mode), count);
    } catch (_) {} // A missing or blocked counter cannot affect play.
  },
  CampusShare: function(namePtr, ptr, size, share, urlPtr) {
    var name = UTF8ToString(namePtr);
    var link = UTF8ToString(urlPtr);
    var type = name.slice(-4) === '.jpg' ? 'image/jpeg' : 'image/png';
    var file = new File([HEAPU8.slice(ptr, ptr + size)], name, { type: type });
    var save = function() {
      var tag=document.createElement('a');
      var href=URL.createObjectURL(file);
      tag.download=name; tag.href=href;
      document.body.appendChild(tag); tag.click(); tag.remove();
      setTimeout(function() { URL.revokeObjectURL(href); }, 30000);
      if (window.hummerEvent) window.hummerEvent('Download Requested');
    };
    if (share && navigator.share && navigator.canShare && navigator.canShare({files:[file]})) {
      navigator.share({title:'Hummer on Campus',text:link,files:[file]}).then(function() {
        if (window.hummerEvent) window.hummerEvent('Share Handoff');
      }, function(error) {
        if(error.name!=='AbortError') save();
      });
    } else save();
  },
  // The Indian edition of our own site can opt in. Portal builds omit
  // the support element and never receive a payee or initiate a payment.
  CampusEmbedded: function() {
    return document.querySelector('meta[name="hummer-portal"]') ? 1 : 0;
  },
  CampusSupport: function() {
    var meta=document.querySelector('meta[name="hummer-india"]');
    if(!meta||self!==top||location.hostname!=='hummer.ash1794.me')return 0;
    if(new URLSearchParams(location.search).get('region')!=='in')return 0;
    var value=meta.content, ptr=_malloc(lengthBytesUTF8(value)+1);
    stringToUTF8(value,ptr,lengthBytesUTF8(value)+1);
    return ptr;
  },
  CampusCopy: function(ptr) {
    var url=UTF8ToString(ptr);
    var fallback=function(){ window.prompt('Copy',url); };
    if(navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(url).then(function() {
        var status=document.getElementById('copy-status');
        if (url.indexOf('https://')===0 && window.hummerEvent) window.hummerEvent('Challenge Copied');
        if(status) {
          status.textContent = url.indexOf('https://')===0 ? 'Challenge link copied' : 'UPI ID copied';
          status.hidden=false;
          clearTimeout(status._timer);
          status._timer=setTimeout(function(){status.hidden=true;},2100);
        }
      },fallback);
    else fallback();
  }
});
