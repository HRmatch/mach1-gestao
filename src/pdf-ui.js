import {quotePdf,reportPdf,reportNames,pdfFile,downloadPdf,sharePdf,openPdf} from './pdf.js';

// User-facing reports only. The database/backup format stays out of the workspace.
export function installPdfUI({getData,isDirty}){
  const dialog=document.createElement('dialog');
  dialog.className='mach1-report-dialog';
  dialog.setAttribute('aria-labelledby','mach1-report-title');
  dialog.innerHTML=`<form id="mach1-report-form">
    <div class="mach1-report-head"><div><small>DOCUMENTOS MACH1</small><h2 id="mach1-report-title">Gerar relatório em PDF</h2></div><button class="mach1-report-close" type="button" aria-label="Fechar relatório">×</button></div>
    <p class="mach1-report-intro">Escolha o documento e os filtros. O arquivo é gerado em formato A4, pronto para salvar, imprimir ou compartilhar.</p>
    <label>Relatório<select name="type"></select></label>
    <div id="mach1-report-period" class="mach1-report-grid" hidden><label>Data inicial<input name="from" type="date"></label><label>Data final<input name="to" type="date"></label></div>
    <div id="mach1-report-stock" hidden><label>Buscar produto, categoria ou localização<input name="query" type="search" placeholder="Todos os produtos"></label><label class="mach1-report-check"><input type="checkbox" name="lowOnly"> Apenas estoque no mínimo ou abaixo</label><label class="mach1-report-check"><input type="checkbox" name="costs"> Incluir custos e margens (uso interno)</label></div>
    <div id="mach1-report-finance" class="mach1-report-grid" hidden><label>Tipo<select name="kind"><option value="todos">Todos</option><option value="receber">A receber</option><option value="pagar">A pagar</option></select></label><label>Situação<select name="status"><option value="todos">Todas</option><option value="Pago">Pago</option><option value="Pendente">Pendente</option></select></label></div>
    <p class="mach1-report-notice" role="status" aria-live="polite"></p>
    <div class="mach1-report-actions"><button type="button" data-mode="download" class="mach1-report-primary">Baixar PDF</button><button type="button" data-mode="open">Abrir PDF / imprimir</button><button type="button" data-mode="share">Compartilhar PDF</button></div>
  </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),notice=dialog.querySelector('.mach1-report-notice');
  const els=form.elements;
  Object.entries(reportNames).filter(([k])=>k!=='recuperacao').forEach(([value,label])=>{const o=document.createElement('option');o.value=value;o.textContent=label;els.type.append(o);});
  function refresh(){const t=els.type.value;dialog.querySelector('#mach1-report-period').hidden=!['orcamentos','financeiro','fechamento','dashboard'].includes(t);dialog.querySelector('#mach1-report-stock').hidden=t!=='estoque';dialog.querySelector('#mach1-report-finance').hidden=t!=='financeiro';notice.textContent=isDirty()?'Atenção: existem alterações ainda não confirmadas. O PDF será identificado como cópia local.':'O relatório usa os dados carregados nesta sessão. Atualize os dados antes de emitir se outros usuários tiverem feito alterações.';}
  els.type.addEventListener('change',refresh);dialog.querySelector('.mach1-report-close').addEventListener('click',()=>dialog.close());
  form.addEventListener('submit',e=>e.preventDefault());
  const perform=async(file,mode)=>{if(mode==='share')return sharePdf(file);if(mode==='open'){openPdf(file);return 'opened';}downloadPdf(file);return 'downloaded';};
  const date=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
  async function docAction(o,mode,notify=()=>{}){
    try{const file=pdfFile(quotePdf(o,{unconfirmed:isDirty()}),(o.tipoDoc==='OrdemServico'?'Mach1-OS-':'Mach1-Orcamento-')+o.numero);const result=await perform(file,mode);if(result==='downloaded')notify('PDF gerado. Confira os arquivos baixados.');else if(result==='shared')notify('PDF compartilhado.');}
    catch(e){console.warn('Mach1 PDF:',e?.name);notify('Não foi possível gerar o PDF. Tente novamente.');}
  }
  window.mach1Document=docAction;
  window.mach1Report=(type='estoque')=>{if(!getData())return;form.reset();els.type.value=reportNames[type]&&type!=='recuperacao'?type:'estoque';refresh();if(!dialog.open)dialog.showModal();};
  dialog.querySelectorAll('[data-mode]').forEach(btn=>btn.addEventListener('click',async()=>{
    const type=els.type.value,period=['orcamentos','financeiro','fechamento','dashboard'].includes(type),from=period?els.from.value:'',to=period?els.to.value:'';
    if(from&&to&&from>to){notice.textContent='A data inicial não pode ser posterior à final.';return;}
    const data=getData();if(!data){notice.textContent='Entre novamente para emitir documentos.';return;}
    try{const opt={from,to,unconfirmed:isDirty(),query:type==='estoque'?els.query.value:'',lowOnly:type==='estoque'&&els.lowOnly.checked,costs:type==='estoque'&&els.costs.checked,kind:type==='financeiro'?els.kind.value:'todos',status:type==='financeiro'?els.status.value:'todos'};
      const file=pdfFile(reportPdf(type,data,opt),'Mach1-'+type+'-'+date());const result=await perform(file,btn.dataset.mode);if(result==='downloaded')notice.textContent='PDF gerado. Confira os arquivos baixados.';else if(result==='shared')notice.textContent='PDF compartilhado.';else if(result==='opened')notice.textContent='Use o visualizador de PDF para imprimir ou salvar.';
    }catch(e){console.warn('Mach1 PDF:',e?.name);notice.textContent='Não foi possível gerar o PDF. Tente novamente.';}
  }));
  return {close:()=>{if(dialog.open)dialog.close();},recovery:()=>{const data=getData();if(!data)return;downloadPdf(pdfFile(reportPdf('recuperacao',data,{unconfirmed:true,costs:true}),'Mach1-Copia-local-'+date()));}};
}
