mergeInto(LibraryManager.library, {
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
    };
    if (share && navigator.share && navigator.canShare && navigator.canShare({files:[file]})) {
      navigator.share({title:'Hummer on Campus',text:link,files:[file]}).catch(function(error) {
        if(error.name!=='AbortError') save();
      });
    } else save();
  },
  CampusCopy: function(ptr) {
    var url=UTF8ToString(ptr);
    var fallback=function(){ window.prompt('Copy your challenge link',url); };
    if(navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(url).catch(fallback);
    else fallback();
  }
});
