import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { formatCpf } from "../cpf.js";
import { formatBRL } from "../format.js";
import { openCancelReceipt, openReceipt, printCancelReceipt } from "../print.js";

// Data de hoje no horário de Brasília (AAAA-MM-DD)
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const daysAgo = (n) => {
  const d = new Date(`${today()}T12:00:00`);
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-CA");
};
const dateTime = (iso) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const time = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const itemsCount = (s) => s.items.reduce((n, i) => n + i.quantity, 0);

// Detalhes da venda escolhida + formulário de estorno
function SaleDetail({ sale, onCancelled, onClose }) {
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [printing, setPrinting] = useState(false);
  const c = sale.cancellation;

  async function submit(e) {
    e.preventDefault();
    if (!confirming) return setConfirming(true);
    setBusy(true);
    setError("");
    try {
      const updated = await api(`/sales/${sale.id}/cancel`, { method: "POST", body: { reason, restock } });
      onCancelled(updated);
      setPrinting(true);
      await printCancelReceipt(updated.id).finally(() => setPrinting(false));
    } catch (err) {
      setError(err.message);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  async function reprint() {
    setPrinting(true);
    try {
      await printCancelReceipt(sale.id);
    } finally {
      setPrinting(false);
    }
  }

  return (
    <section className={`panel ${c ? "refund-done" : ""}`}>
      <div className="panel-head">
        <h3>
          Venda nº {sale.id}
          {c && <span className="tag tag-off tag-gap">Estornada</span>}
        </h3>
        <button type="button" className="link small-btn" onClick={onClose}>Fechar</button>
      </div>

      <div className="refund-info">
        <div><span className="muted">Data</span> {dateTime(sale.created_at)}</div>
        <div><span className="muted">Atendente</span> {sale.seller}</div>
        <div><span className="muted">Pagamento</span> {sale.payment_method}</div>
        {sale.customer && (
          <div><span className="muted">Cliente</span> {sale.customer.name} · {formatCpf(sale.customer.cpf)}</div>
        )}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Produto</th><th className="num">Qtd.</th><th className="num">Unit.</th><th className="num">Subtotal</th></tr>
          </thead>
          <tbody className="no-click">
            {sale.items.map((i, n) => (
              <tr key={n}>
                <td>{i.product_name}{i.product_id == null && <span className="muted"> (produto excluído)</span>}</td>
                <td className="num">{i.quantity}</td>
                <td className="num">{formatBRL(i.unit_price)}</td>
                <td className="num">{formatBRL(i.subtotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td>Total</td><td className="num">{itemsCount(sale)}</td><td /><td className="num">{formatBRL(sale.total)}</td></tr>
          </tfoot>
        </table>
      </div>

      {c ? (
        <>
          <div className="warn-box">
            Estornada em <strong>{dateTime(c.created_at)}</strong> por <strong>{c.canceled_by}</strong>
            {" · "}itens {c.restocked ? "devolvidos ao estoque" : "não voltaram ao estoque"}
            <br />Motivo: {c.reason}
          </div>
          <div className="row">
            <button type="button" onClick={reprint} disabled={printing}>
              {printing ? "Imprimindo…" : "Imprimir comprovante de estorno"}
            </button>
            <button type="button" className="secondary" onClick={() => openCancelReceipt(sale.id, "a4")}>Ver / PDF</button>
            <button type="button" className="secondary" onClick={() => openReceipt(sale.id)}>Recibo original</button>
          </div>
        </>
      ) : (
        <form className="stack-sm" onSubmit={submit}>
          <label>
            Motivo do estorno
            <textarea
              value={reason}
              onChange={(e) => { setReason(e.target.value); setConfirming(false); }}
              required minLength={3} maxLength={300} rows={2}
              placeholder="Ex.: cliente desistiu da compra, produto com defeito, erro no lançamento…"
            />
          </label>
          <label className="check">
            <input type="checkbox" checked={restock} onChange={(e) => { setRestock(e.target.checked); setConfirming(false); }} />
            Devolver os itens ao estoque
          </label>
          {!restock && <p className="warn-text">Os itens não voltarão ao estoque (ex.: produto danificado).</p>}
          {sale.is_store_credit && (
            <p className="muted small-left">Venda no fiado: o valor volta para o limite do funcionário e sai do desconto em folha.</p>
          )}
          {error && <div className="error">{error}</div>}
          {confirming && (
            <div className="warn-box">
              Confirma o estorno de <strong>{formatBRL(sale.total)}</strong> da venda nº {sale.id} ({sale.payment_method})?
              Esta ação não pode ser desfeita.
            </div>
          )}
          <div className="row">
            <button className={confirming ? "danger" : ""} disabled={busy || reason.trim().length < 3}>
              {busy ? "Estornando…" : confirming ? "Confirmar estorno" : "Estornar venda"}
            </button>
            {confirming && <button type="button" className="secondary" onClick={() => setConfirming(false)}>Voltar</button>}
          </div>
        </form>
      )}
    </section>
  );
}

export default function Refunds() {
  const [number, setNumber] = useState("");
  const [sale, setSale] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [day, setDay] = useState(today);
  const [sales, setSales] = useState([]);

  const [from, setFrom] = useState(() => daysAgo(30));
  const [to, setTo] = useState(today);
  const [log, setLog] = useState([]);
  const [logError, setLogError] = useState("");

  const loadSales = useCallback((d) => api(`/sales?date=${d}&limit=200`).then(setSales).catch((e) => setError(e.message)), []);
  const loadLog = useCallback(
    (f, t) => {
      setLogError("");
      const q = new URLSearchParams();
      if (f) q.set("date_from", f);
      if (t) q.set("date_to", t);
      return api(`/sales/cancellations?${q}`).then(setLog).catch((e) => setLogError(e.message));
    },
    [],
  );

  useEffect(() => { if (day) loadSales(day); }, [day, loadSales]);
  useEffect(() => { loadLog(from, to); }, [from, to, loadLog]);

  async function open(id) {
    setError("");
    setNotice("");
    try {
      setSale(await api(`/sales/${id}`));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setSale(null);
      setError(e.status === 404 ? `Venda nº ${id} não encontrada.` : e.message);
    }
  }

  function search(e) {
    e.preventDefault();
    const id = parseInt(number, 10);
    if (id > 0) open(id);
  }

  function onCancelled(updated) {
    setSale(updated);
    setNotice(`Venda nº ${updated.id} estornada (${formatBRL(updated.cancellation.total)}).`);
    loadSales(day);
    loadLog(from, to);
  }

  return (
    <div className="stack">
      <div className="panel-head">
        <h2>Estornos</h2>
        <form className="row" onSubmit={search}>
          <input
            className="search" inputMode="numeric" placeholder="Nº da venda" value={number}
            onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} aria-label="Número da venda"
          />
          <button className="btn-pad" disabled={!number}>Buscar</button>
        </form>
      </div>
      <p className="muted small-left">
        O estorno não apaga a venda: ela fica marcada como estornada, com quem fez, quando e o motivo. O valor sai do
        fechamento de caixa do dia do estorno.
      </p>

      {notice && <div className="success">{notice}</div>}
      {error && <div className="error">{error}</div>}
      {sale && <SaleDetail key={sale.id} sale={sale} onCancelled={onCancelled} onClose={() => setSale(null)} />}

      <section className="panel">
        <div className="panel-head">
          <h3>Vendas do dia</h3>
          <input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} aria-label="Dia" />
        </div>
        {sales.length === 0 ? (
          <p className="muted">Nenhuma venda neste dia.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Nº</th><th>Hora</th><th>Atendente</th><th>Cliente</th><th>Pagamento</th><th className="num">Total</th><th></th></tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id} onClick={() => open(s.id)} className={s.cancellation ? "dim" : ""}>
                    <td>{s.id}</td>
                    <td>{time(s.created_at)}</td>
                    <td>{s.seller}</td>
                    <td>{s.customer ? s.customer.name : <span className="muted">—</span>}</td>
                    <td>{s.payment_method}</td>
                    <td className="num">{formatBRL(s.total)}</td>
                    <td className="num">
                      {s.cancellation ? <span className="tag tag-off">Estornada</span> : <span className="link-text">Estornar</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h3>Log de estornos</h3>
          <div className="row">
            <label>De <input type="date" value={from} max={to || today()} onChange={(e) => setFrom(e.target.value)} /></label>
            <label>Até <input type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        </div>
        {logError && <div className="error">{logError}</div>}
        {log.length === 0 ? (
          <p className="muted">Nenhum estorno no período.</p>
        ) : (
          <>
            <p className="muted small-left">
              {log.length} estorno(s) · {formatBRL(log.reduce((t, c) => t + c.total, 0))}
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Estornado em</th><th>Venda</th><th>Por</th><th>Motivo</th><th>Pagamento</th>
                    <th>Estoque</th><th className="num">Valor</th><th></th>
                  </tr>
                </thead>
                <tbody className="no-click">
                  {log.map((c) => (
                    <tr key={c.id}>
                      <td>{dateTime(c.created_at)}</td>
                      <td>
                        <button type="button" className="link small-btn" onClick={() => open(c.sale_id)}>nº {c.sale_id}</button>
                        <div className="muted small-left">{dateTime(c.sale_created_at)} · {c.seller}{c.customer && ` · ${c.customer}`}</div>
                      </td>
                      <td>{c.canceled_by}</td>
                      <td className="refund-reason">{c.reason}</td>
                      <td>{c.payment_method}</td>
                      <td>{c.restocked ? "Devolvido" : <span className="warn-text">Não devolvido</span>}</td>
                      <td className="num">{formatBRL(c.total)}</td>
                      <td className="num">
                        <button type="button" className="link small-btn" onClick={() => openCancelReceipt(c.sale_id)}>Comprovante</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
