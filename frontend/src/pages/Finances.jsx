import {
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";

import {
  Wallet,
  TrendingUp,
  TrendingDown,
  Receipt,
  Plus,
  Search,
  RefreshCw,
  X,
} from "lucide-react";

import apiClient, {
  getApiErrorMessage,
} from "../api/apiClient";

import "./Finances.css";

// ==========================================
// INITIAL FORM
// ==========================================

const initialForm = () => ({
  transaction_type: "income",
  category: "",
  amount: "",
  payment_method: "cash",
  member_id: "",
  description: "",
  transaction_date: new Date().toLocaleDateString("en-CA"),
});

// ==========================================
// FORMATTING HELPERS
// ==========================================

const formatMoney = (value) =>
  new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: "GHS",
    minimumFractionDigits: 2,
  }).format(Number(value || 0));

const formatDate = (value) =>
  value ? String(value).slice(0, 10) : "—";

const isCancelled = (error, controller) =>
  controller.signal.aborted ||
  error?.code === "ERR_CANCELED";

// ==========================================
// TRANSACTION CATEGORIES
// ==========================================

const incomeCategories = [
  "Tithe",
  "Sunday Offering",
  "Thanksgiving Offering",
  "Donation",
  "Fundraising",
  "Special Contribution",
  "Other Income",
];

const expenseCategories = [
  "Utilities",
  "Maintenance",
  "Welfare",
  "Outreach",
  "Salaries",
  "Equipment",
  "Administration",
  "Other Expense",
];

// ==========================================
// MAIN FINANCES COMPONENT
// ==========================================

export default function Finances() {
  const [transactions, setTransactions] =
    useState([]);

  const [members, setMembers] = useState([]);

  const [summary, setSummary] = useState(null);

  const [search, setSearch] = useState("");

  const [filter, setFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState(initialForm);

  const [loading, setLoading] = useState(true);

  const [membersLoading, setMembersLoading] =
    useState(true);

  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");

  const [message, setMessage] = useState("");

  const [membersError, setMembersError] =
    useState("");

  // ==========================================
  // REQUEST REFERENCES
  // ==========================================

  const mountedRef = useRef(false);

  const financesControllerRef = useRef(null);

  const membersControllerRef = useRef(null);

  const saveControllerRef = useRef(null);

  const savingRef = useRef(false);

  // ==========================================
  // FETCH FINANCIAL RECORDS AND SUMMARY
  // ==========================================

  const fetchFinances = useCallback(async () => {
    if (!mountedRef.current) return;

    financesControllerRef.current?.abort();

    const controller = new AbortController();

    financesControllerRef.current = controller;

    setLoading(true);
    setError("");

    try {
      const [
        transactionsResponse,
        summaryResponse,
      ] = await Promise.all([
        apiClient.get("/finances", {
          signal: controller.signal,
        }),

        apiClient.get("/finances/summary", {
          signal: controller.signal,
        }),
      ]);

      if (
        !mountedRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

      const transactionList =
        transactionsResponse.data.transactions;

      const financialSummary =
        summaryResponse.data.summary;

      if (!Array.isArray(transactionList)) {
        throw new Error(
          "Invalid financial transactions response."
        );
      }

      if (
        !financialSummary ||
        typeof financialSummary !== "object" ||
        Array.isArray(financialSummary)
      ) {
        throw new Error(
          "Invalid financial summary response."
        );
      }

      setTransactions(transactionList);

      setSummary(financialSummary);
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      setTransactions([]);
      setSummary(null);

      setError(
        getApiErrorMessage(
          err,
          "Unable to load financial records."
        )
      );

      controller.abort();
    } finally {
      if (
        mountedRef.current &&
        financesControllerRef.current === controller
      ) {
        setLoading(false);

        financesControllerRef.current = null;
      }
    }
  }, []);

  // ==========================================
  // FETCH CHURCH MEMBERS
  // ==========================================

  const fetchMembers = useCallback(async () => {
    if (!mountedRef.current) return;

    membersControllerRef.current?.abort();

    const controller = new AbortController();

    membersControllerRef.current = controller;

    setMembersLoading(true);

    setMembersError("");

    try {
      const response = await apiClient.get(
        "/members",
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

      if (!Array.isArray(response.data.members)) {
        throw new Error(
          "Invalid member list response."
        );
      }

      setMembers(response.data.members);
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      setMembers([]);

      setMembersError(
        "Member list unavailable. You can still record transactions without selecting a member."
      );
    } finally {
      if (
        mountedRef.current &&
        membersControllerRef.current === controller &&
        !controller.signal.aborted
      ) {
        setMembersLoading(false);

        membersControllerRef.current = null;
      }
    }
  }, []);

  // ==========================================
  // INITIAL LOAD AND COMPONENT CLEANUP
  // ==========================================

  useEffect(() => {
    mountedRef.current = true;

    fetchFinances();
    fetchMembers();

    return () => {
      mountedRef.current = false;

      financesControllerRef.current?.abort();

      membersControllerRef.current?.abort();

      saveControllerRef.current?.abort();

      financesControllerRef.current = null;

      membersControllerRef.current = null;

      saveControllerRef.current = null;
    };
  }, [fetchFinances, fetchMembers]);

  // ==========================================
  // REFRESH FINANCIAL DATA
  // ==========================================

  const handleRefresh = async () => {
    if (savingRef.current) return;

    setMessage("");

    await Promise.all([
      fetchFinances(),
      fetchMembers(),
    ]);
  };

  // ==========================================
  // HANDLE FORM INPUT
  // ==========================================

  const handleChange = (event) => {
    if (savingRef.current) return;

    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,

      [name]: value,

      ...(name === "transaction_type"
        ? { category: "" }
        : {}),
    }));
  };

  // ==========================================
  // OPEN TRANSACTION FORM
  // ==========================================

  const openForm = (type = "income") => {
    if (savingRef.current) return;

    setForm({
      ...initialForm(),

      transaction_type: type,
    });

    setError("");
    setMessage("");
    setShowForm(true);
  };

  // ==========================================
  // CLOSE TRANSACTION FORM
  // ==========================================

  const handleCloseForm = () => {
    if (savingRef.current) return;

    setShowForm(false);
    setError("");
  };

  // ==========================================
  // SAVE FINANCIAL TRANSACTION
  // ==========================================

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (savingRef.current) return;

    // Validate transaction type.

    if (
      !["income", "expense"].includes(
        form.transaction_type
      )
    ) {
      setError("Invalid transaction type.");

      return;
    }

    // Validate transaction category.

    const allowedCategories =
      form.transaction_type === "income"
        ? incomeCategories
        : expenseCategories;

    if (!allowedCategories.includes(form.category)) {
      setError(
        "Please select a valid transaction category."
      );

      return;
    }

    // Validate amount against NUMERIC(12,2).

    if (
      !/^\d{1,10}(\.\d{1,2})?$/.test(form.amount) ||
      Number(form.amount) <= 0
    ) {
      setError(
        "Enter a positive amount with up to two decimal places."
      );

      return;
    }

    // Validate payment method.

    if (
      ![
        "cash",
        "mobile_money",
        "bank_transfer",
        "cheque",
        "other",
      ].includes(form.payment_method)
    ) {
      setError("Invalid payment method.");

      return;
    }

    if (!form.transaction_date) {
      setError(
        "Please select a transaction date."
      );

      return;
    }

    // Prevent overlapping submissions.

    savingRef.current = true;

    const controller = new AbortController();

    saveControllerRef.current = controller;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const payload = {
        ...form,

        member_id: form.member_id || null,
      };

      await apiClient.post(
        "/finances",
        payload,
        {
          signal: controller.signal,
        }
      );

      if (
        !mountedRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

      setShowForm(false);

      setForm(initialForm());

      setMessage(
        "Financial transaction saved successfully."
      );

      await fetchFinances();
    } catch (err) {
      if (
        !mountedRef.current ||
        isCancelled(err, controller)
      ) {
        return;
      }

      // A network failure does not necessarily mean
      // that the transaction was not saved.

      if (!err.response) {
        setError(
          "Unable to confirm whether the transaction was saved. Close this form and refresh financial records before attempting to submit again."
        );
      } else {
        setError(
          getApiErrorMessage(
            err,
            "Unable to save financial transaction."
          )
        );
      }
    } finally {
      if (
        saveControllerRef.current === controller
      ) {
        savingRef.current = false;

        saveControllerRef.current = null;

        if (mountedRef.current) {
          setSaving(false);
        }
      }
    }
  };

  // ==========================================
  // SEARCH AND FILTER TRANSACTIONS
  // ==========================================

  const filteredTransactions =
    transactions.filter((transaction) => {
      const matchesType =
        filter === "all" ||
        transaction.transaction_type === filter;

      const searchable = [
        transaction.transaction_reference,
        transaction.transaction_type,
        transaction.category,
        transaction.description,
        transaction.first_name,
        transaction.last_name,
        transaction.membership_number,
        transaction.payment_method,
        formatDate(transaction.transaction_date),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return (
        matchesType &&
        searchable.includes(
          search.toLowerCase().trim()
        )
      );
    });

  // ==========================================
  // FINANCIAL STATISTICS
  // ==========================================

  const stats = [
    {
      title: "Total Income",
      value: summary?.total_income,
      icon: TrendingUp,
      style: "income",
    },
    {
      title: "Total Expenses",
      value: summary?.total_expenses,
      icon: TrendingDown,
      style: "expense",
    },
    {
      title: "Net Balance",
      value: summary?.net_balance,
      icon: Wallet,
      style: "balance",
    },
    {
      title: "Transactions",
      value: summary?.total_transactions,
      icon: Receipt,
      style: "transactions",
    },
  ];

  const categories =
    form.transaction_type === "income"
      ? incomeCategories
      : expenseCategories;

  // ==========================================
  // RENDER FINANCIAL MANAGEMENT PAGE
  // ==========================================

  return (
    <div className="finances-page">

      {/* PAGE HEADING */}

      <div className="finances-heading">

        <div>
          <h1>Financial Management</h1>

          <p>
            Manage church income, expenses,
            and financial records.
          </p>
        </div>

        <div className="finances-heading-actions">

          <button
            type="button"
            className="finances-income-btn"
            onClick={() => openForm("income")}
            disabled={saving}
          >
            <Plus size={18} />

            Record Income
          </button>

          <button
            type="button"
            className="finances-expense-btn"
            onClick={() => openForm("expense")}
            disabled={saving}
          >
            <Plus size={18} />

            Record Expense
          </button>

        </div>

      </div>

      {/* SUCCESS MESSAGE */}

      {message && (
        <div
          className="finances-alert success"
          role="status"
        >
          {message}
        </div>
      )}

      {/* ERROR MESSAGE */}

      {!showForm && error && (
        <div
          className="finances-alert error"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* FINANCIAL STATISTICS */}

      <div className="finances-stats">

        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              className={`finances-stat-card ${stat.style}`}
              key={stat.title}
            >

              <div className="finances-stat-icon">
                <Icon size={23} />
              </div>

              <span>{stat.title}</span>

              <strong>
                {loading ||
                !summary ||
                stat.value === null ||
                stat.value === undefined
                  ? "—"
                  : stat.style === "transactions"
                  ? stat.value
                  : formatMoney(stat.value)}
              </strong>

            </div>
          );
        })}

      </div>

      {/* FINANCIAL TRANSACTIONS TABLE */}

      <div className="finances-table-card">

        <div className="finances-toolbar">

          <div className="finances-search">

            <Search size={18} />

            <input
              type="search"
              placeholder="Search transactions..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />

          </div>

          <select
            value={filter}
            onChange={(event) =>
              setFilter(event.target.value)
            }
            aria-label="Filter transactions"
          >
            <option value="all">
              All Transactions
            </option>

            <option value="income">
              Income
            </option>

            <option value="expense">
              Expenses
            </option>
          </select>

          <button
            type="button"
            className="finances-refresh"
            onClick={handleRefresh}
            disabled={
              loading ||
              saving ||
              membersLoading
            }
          >
            <RefreshCw size={18} />

            Refresh
          </button>

        </div>

        <div className="finances-table-wrapper">

          <table className="finances-table">

            <thead>

              <tr>
                <th>Date</th>
                <th>Reference</th>
                <th>Type</th>
                <th>Category</th>
                <th>Amount</th>
                <th>Payment Method</th>
                <th>Member</th>
              </tr>

            </thead>

            <tbody>

              {loading ? (

                <tr>
                  <td
                    colSpan={7}
                    className="finances-empty"
                  >
                    Loading financial records...
                  </td>
                </tr>

              ) : !summary &&
                transactions.length === 0 ? (

                <tr>
                  <td
                    colSpan={7}
                    className="finances-empty"
                  >
                    Financial records are unavailable.
                    Please refresh and try again.
                  </td>
                </tr>

              ) : filteredTransactions.length === 0 ? (

                <tr>
                  <td
                    colSpan={7}
                    className="finances-empty"
                  >
                    No transactions found.
                  </td>
                </tr>

              ) : (

                filteredTransactions.map(
                  (transaction) => (

                    <tr key={transaction.id}>

                      <td>
                        {formatDate(
                          transaction.transaction_date
                        )}
                      </td>

                      <td className="finances-reference">
                        {transaction.transaction_reference}
                      </td>

                      <td>

                        <span
                          className={`finances-type ${
                            transaction.transaction_type
                          }`}
                        >
                          {transaction.transaction_type}
                        </span>

                      </td>

                      <td>
                        {transaction.category}
                      </td>

                      <td
                        className={
                          transaction.transaction_type ===
                          "income"
                            ? "finances-positive"
                            : "finances-negative"
                        }
                      >
                        {transaction.transaction_type ===
                        "income"
                          ? "+"
                          : "−"}

                        {formatMoney(
                          transaction.amount
                        )}
                      </td>

                      <td>
                        {transaction.payment_method
                          ?.replaceAll("_", " ") ||
                          "—"}
                      </td>

                      <td>
                        {[
                          transaction.first_name,
                          transaction.last_name,
                        ]
                          .filter(Boolean)
                          .join(" ") || "—"}
                      </td>

                    </tr>

                  )
                )

              )}

            </tbody>

          </table>

        </div>

      </div>

      {/* RECORD TRANSACTION MODAL */}

      {showForm && (

        <div className="finances-modal-overlay">

          <div
            className="finances-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finance-form-title"
          >

            <div className="finances-modal-header">

              <h2 id="finance-form-title">

                Record{" "}

                {form.transaction_type === "income"
                  ? "Income"
                  : "Expense"}

              </h2>

              <button
                type="button"
                onClick={handleCloseForm}
                disabled={saving}
                aria-label="Close form"
              >
                <X size={22} />
              </button>

            </div>

            {error && (
              <div
                className="finances-alert error"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit}>

              <div className="finances-form-grid">

                {/* TRANSACTION TYPE */}

                <div className="finances-form-field">

                  <label htmlFor="transaction_type">
                    Transaction Type
                  </label>

                  <select
                    id="transaction_type"
                    name="transaction_type"
                    value={form.transaction_type}
                    onChange={handleChange}
                    disabled={saving}
                  >

                    <option value="income">
                      Income
                    </option>

                    <option value="expense">
                      Expense
                    </option>

                  </select>

                </div>

                {/* CATEGORY */}

                <div className="finances-form-field">

                  <label htmlFor="category">
                    Category
                  </label>

                  <select
                    id="category"
                    name="category"
                    value={form.category}
                    onChange={handleChange}
                    disabled={saving}
                    required
                  >

                    <option value="">
                      Select Category
                    </option>

                    {categories.map((category) => (

                      <option
                        key={category}
                        value={category}
                      >
                        {category}
                      </option>

                    ))}

                  </select>

                </div>

                {/* TRANSACTION AMOUNT */}

                <div className="finances-form-field">

                  <label htmlFor="amount">
                    Amount (GH₵)
                  </label>

                  <input
                    id="amount"
                    name="amount"
                    type="number"
                    min="0.01"
                    max="9999999999.99"
                    step="0.01"
                    value={form.amount}
                    onChange={handleChange}
                    disabled={saving}
                    required
                  />

                </div>

                {/* PAYMENT METHOD */}

                <div className="finances-form-field">

                  <label htmlFor="payment_method">
                    Payment Method
                  </label>

                  <select
                    id="payment_method"
                    name="payment_method"
                    value={form.payment_method}
                    onChange={handleChange}
                    disabled={saving}
                  >

                    <option value="cash">
                      Cash
                    </option>

                    <option value="mobile_money">
                      Mobile Money
                    </option>

                    <option value="bank_transfer">
                      Bank Transfer
                    </option>

                    <option value="cheque">
                      Cheque
                    </option>

                    <option value="other">
                      Other
                    </option>

                  </select>

                </div>

                {/* TRANSACTION DATE */}

                <div className="finances-form-field">

                  <label htmlFor="transaction_date">
                    Transaction Date
                  </label>

                  <input
                    id="transaction_date"
                    name="transaction_date"
                    type="date"
                    value={form.transaction_date}
                    onChange={handleChange}
                    disabled={saving}
                    required
                  />

                </div>

                {/* ASSOCIATED MEMBER */}

                <div className="finances-form-field">

                  <label htmlFor="member_id">
                    Associated Member (Optional)
                  </label>

                  <select
                    id="member_id"
                    name="member_id"
                    value={form.member_id}
                    onChange={handleChange}
                    disabled={
                      saving || membersLoading
                    }
                  >

                    <option value="">
                      {membersLoading
                        ? "Loading members..."
                        : "No Member Selected"}
                    </option>

                    {members.map((member) => (

                      <option
                        key={member.id}
                        value={member.id}
                      >

                        {member.membership_number}
                        {" — "}
                        {member.first_name}
                        {" "}
                        {member.last_name}

                      </option>

                    ))}

                  </select>

                </div>

                {membersError && (
                  <p className="finances-form-note">
                    {membersError}
                  </p>
                )}

                {/* DESCRIPTION */}

                <div className="finances-form-field full-width">

                  <label htmlFor="description">
                    Description
                  </label>

                  <textarea
                    id="description"
                    name="description"
                    rows={3}
                    value={form.description}
                    onChange={handleChange}
                    placeholder="Enter transaction details..."
                    disabled={saving}
                  />

                </div>

              </div>

              {/* FORM ACTIONS */}

              <div className="finances-form-actions">

                <button
                  type="button"
                  className="finances-cancel-btn"
                  onClick={handleCloseForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="finances-income-btn"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : "Save Transaction"}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

    </div>
  );
}