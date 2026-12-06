const base = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let runtime;
self.onmessage = async ({data:{id,code,stdin}}) => {
  const send = (type,text,extra = {}) => self.postMessage({id,type,text,...extra});
  let started = false;
  let globals;
  let remaining = 17000;
  try {
    if (!runtime) {
      const {loadPyodide} = await import(base + 'pyodide.mjs');
      runtime = await loadPyodide({indexURL:base});
    }
    started = true;
    send('ready');
    const lines = stdin.length ? stdin.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n') : [];
    let index = 0;
    const write = line => {
      if (remaining <= 0) return;
      send('output',(line + '\n').slice(0,remaining));
      remaining -= line.length + 1;
    };
    runtime.setStdin({stdin:() => index < lines.length ? lines[index++] : undefined});
    runtime.setStdout({batched:write});
    runtime.setStderr({batched:write});
    globals = runtime.toPy({__name__:'__main__'});
    runtime.runPython(code,{globals});
    send('done');
  } catch (error) {
    send('error',String(error).slice(0,8000),{startup:!started});
  } finally {
    globals?.destroy();
  }
};
