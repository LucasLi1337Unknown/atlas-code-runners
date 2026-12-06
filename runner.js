const $ = id => document.getElementById(id);
const isPython = document.body.dataset.language === 'python';
const samples = isPython ? {
  sum: ['a, b = map(int, input().split())\nprint(a + b)\n','3 5\n'],
  loop: ['for i in range(1, 6):\n    print(i * i)\n','']
} : {
  sum: ['#include <iostream>\n\nint main() {\n    int a, b;\n    if (std::cin >> a >> b) {\n        std::cout << a + b << \'\\n\';\n    }\n}\n','3 5\n'],
  loop: ['#include <iostream>\n\nint main() {\n    for (int i = 1; i <= 5; ++i) {\n        std::cout << i * i << \'\\n\';\n    }\n}\n','']
};
let active;
let worker;
const outputLimit = 16000;

function setExample() {
  const [source,input] = samples[$('sample').value];
  $('source').value = source;
  $('input').value = input;
}
function finish(job, status, output) {
  if (active !== job) return;
  clearTimeout(job.timer);
  active = null;
  $('run').disabled = false;
  $('stop').disabled = true;
  $('status').textContent = status;
  if (output !== undefined) $('output').textContent = output || '（没有输出）';
}
function appendOutput(text) {
  const box = $('output');
  if (box.textContent.length >= outputLimit) return;
  box.textContent += text.slice(0, outputLimit - box.textContent.length);
  if (box.textContent.length === outputLimit) box.textContent += '\n… 输出已截断';
}
function stop(status) {
  if (!active) return;
  if (worker) { worker.terminate(); worker = null; }
  active.abort?.abort();
  finish(active, status);
}
function runPython(job, code, stdin) {
  if (!worker) {
    worker = new Worker('./runner-python.js', {type:'module'});
    worker.onmessage = ({data}) => {
      const current = active;
      if (!current || data.id !== current.id) return;
      if (data.type === 'ready') {
        clearTimeout(current.timer);
        $('status').textContent = '运行中…';
        current.timer = setTimeout(() => stop('运行超时，已停止。'), 6000);
      } else if (data.type === 'output') appendOutput(data.text);
      else if (data.type === 'done') finish(current, '运行完成。', $('output').textContent);
      else if (data.type === 'error') {
        appendOutput(data.text);
        finish(current, data.startup ? 'Python 运行环境加载失败。' : 'Python 运行出错。');
        if (data.startup) { worker.terminate(); worker = null; }
      }
    };
    worker.onerror = () => stop('Python 运行环境加载失败，请重试。');
  }
  $('status').textContent = '正在加载或启动 Python…';
  worker.postMessage({id:job.id,code,stdin});
}
async function runCpp(job, code, stdin) {
  job.abort = new AbortController();
  try {
    const response = await fetch('https://wandbox.org/api/compile.json', {
      method:'POST', headers:{'Content-Type':'application/json'}, signal:job.abort.signal,
      body:JSON.stringify({compiler:'gcc-13.2.0',options:'c++17',code,stdin,save:false})
    });
    if (!response.ok) throw Error('Wandbox 返回 HTTP ' + response.status + '。');
    const result = await response.json();
    const sections = [result.compiler_message, result.program_message, result.signal].filter(Boolean);
    const output = sections.join('\n');
    const status = result.signal ? '程序被终止。' :
      String(result.status) === '0' ? '运行完成。' :
      result.compiler_error && !result.program_message ? '编译失败。' : '程序退出码：' + (result.status ?? '未知');
    finish(job,status,output.slice(0,outputLimit) + (output.length > outputLimit ? '\n… 输出已截断' : ''));
  } catch (error) {
    finish(job,'C++ 运行服务暂时不可用。',error.message);
  }
}
function run() {
  if (active) return;
  const code = $('source').value;
  const stdin = $('input').value;
  if (!code.trim()) { $('status').textContent = '请先输入代码。'; return; }
  if (code.length > 24000 || stdin.length > 12000) { $('status').textContent = '请缩短代码或输入。'; return; }
  const job = {id:Date.now()};
  active = job;
  $('run').disabled = true;
  $('stop').disabled = false;
  $('status').textContent = isPython ? '正在初始化…' : '正在编译并运行…';
  $('output').textContent = '';
  job.timer = setTimeout(() => stop(isPython ? '加载超时，请重试。' : '请求超时，已停止等待。'),35000);
  if (isPython) {
    try { runPython(job,code,stdin); } catch(error) { finish(job,'无法启动 Python。',error.message); }
  } else runCpp(job,code,stdin);
}
$('source').addEventListener('keydown',event => {
  if (event.key !== 'Tab' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const editor = event.currentTarget;
  const {selectionStart,selectionEnd} = editor;
  if (editor.value.length - (selectionEnd - selectionStart) + 4 > editor.maxLength) return;
  editor.setRangeText('    ',selectionStart,selectionEnd,'end');
});
$('sample').addEventListener('change',setExample);
$('reset').addEventListener('click',setExample);
$('run').addEventListener('click',run);
$('stop').addEventListener('click',() => stop(isPython ? '运行已停止。' : '已停止等待结果。'));
document.addEventListener('keydown',event => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); run(); }
});
setExample();
