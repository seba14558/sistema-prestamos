import React, { useState, useEffect } from 'react';
import {
  Box, Button, TextField, Typography, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow,
  InputAdornment, Alert, CircularProgress, Card, Grid, MenuItem,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton,
  TablePagination
} from '@mui/material';
import { Search, Payment, AttachMoney, CalendarToday, Edit, Delete } from '@mui/icons-material';
import api, { editarPago, eliminarPago } from '../../services/api';
import Toast from '../../components/Toast';
import ConfirmDialog from '../../components/ConfirmDialog';
import TableSkeleton from '../../components/TableSkeleton';
import { formatDateDisplay } from '../../utils/date';

interface Loan {
  id: number;
  cliente_id: number;
  cliente_nombre?: string;
  cliente_apellido?: string;
  monto: string | number;
  monto_total?: string | number;
  estado: string;
  plan?: string;
  fecha_vencimiento?: string;
}

interface Payment {
  id: number;
  prestamo_id: number;
  monto: string | number;
  fecha_pago: string;
  cliente_nombre?: string;
  cliente_apellido?: string;
}

const getLocalDateString = () => {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};

const CollectionPage: React.FC = () => {
  const [loans, setLoans] = useState<Loan[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [paymentsPage, setPaymentsPage] = useState(0);
  const [paymentsRowsPerPage, setPaymentsRowsPerPage] = useState(5);
  
  // Estado del formulario
  const [prestamoId, setPrestamoId] = useState<number | ''>('');
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null);
  const [saldoPendiente, setSaldoPendiente] = useState<number | null>(null);
  const [loadingSaldo, setLoadingSaldo] = useState(false);
  const [monto, setMonto] = useState('');
  const [fechaPago, setFechaPago] = useState(getLocalDateString());
  
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Estado para edición de pago
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [editMonto, setEditMonto] = useState('');
  const [editFechaPago, setEditFechaPago] = useState('');

  // Toast
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' | 'warning' | 'info' });

  const showToast = (message: string, severity: 'success' | 'error' | 'warning' | 'info' = 'success') => {
    setToast({ open: true, message, severity });
  };

  const handleCloseToast = () => {
    setToast({ ...toast, open: false });
  };

  // Confirm Dialog
  const [confirmDialog, setConfirmDialog] = useState({ open: false, title: '', message: '', onConfirm: () => {} });

  const showConfirmDialog = (title: string, message: string, onConfirm: () => void) => {
    setConfirmDialog({ open: true, title, message, onConfirm });
  };

  const handleCloseConfirmDialog = () => {
    setConfirmDialog({ ...confirmDialog, open: false });
  };

  const fetchData = async () => {
    setLoading(true);
    setError('');
    try {
      const [loansRes, paymentsRes] = await Promise.all([
        api.get('/prestamos'),
        api.get('/pagos/recaudacion')
      ]);
      
      // Filtrar préstamos activos, morosos o vencidos (no pagados)
      // Primero filtramos por estado, luego calculamos el saldo pendiente para cada préstamo
      const activeLoans = loansRes.data.filter((l: Loan) => {
        if (l.estado === 'pagado') return false;
        
        // Calcular saldo pendiente basado en los pagos
        const loanPayments = paymentsRes.data.filter((p: Payment) => p.prestamo_id === l.id);
        const totalPagado = loanPayments.reduce((sum: number, p: Payment) => sum + Number(p.monto), 0);
        const saldoPendiente = Number(l.monto_total ?? l.monto) - totalPagado;
        
        // Solo mostrar si tiene saldo pendiente mayor a 0.01 (tolerancia)
        return saldoPendiente > 0.01;
      });
      setLoans(activeLoans);
      setPayments(paymentsRes.data);
    } catch (err) {
      console.error(err);
      setError('Error al obtener información de cobros del servidor.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    
    // Detectar si el usuario es admin
    const userStr = localStorage.getItem('user');
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        setIsAdmin(user.rol === 'admin');
      } catch (e) {
        console.error('Error al parsear usuario:', e);
      }
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!prestamoId || !monto || !fechaPago) {
      setFormError('Por favor, completa todos los campos.');
      return;
    }

    const numMonto = parseFloat(monto);
    if (isNaN(numMonto) || numMonto <= 0) {
      setFormError('El monto debe ser un valor positivo.');
      return;
    }

    setFormSubmitting(true);
    try {
      await api.post('/pagos', {
        prestamo_id: Number(prestamoId),
        fecha_pago: fechaPago,
        monto: numMonto
      });

      setFormSuccess('¡Cobro registrado exitosamente en el sistema!');
      setPrestamoId('');
      setSelectedLoan(null);
      setSaldoPendiente(null);
      setMonto('');
      setFechaPago(getLocalDateString());
      showToast('Cobro registrado exitosamente', 'success');
      
      // Recargar listados
      await fetchData();
    } catch (err: any) {
      console.error(err);
      setFormError(err.response?.data?.message || 'Error al registrar el cobro.');
      showToast('Error al registrar el cobro', 'error');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleEditPayment = (payment: Payment) => {
    setEditingPayment(payment);
    setEditMonto(String(payment.monto));
    setEditFechaPago(payment.fecha_pago);
    setEditDialogOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!editingPayment) return;

    const numMonto = parseFloat(editMonto);
    if (isNaN(numMonto) || numMonto <= 0) {
      setFormError('El monto debe ser un valor positivo.');
      return;
    }

    try {
      await editarPago(editingPayment.id, {
        fecha_pago: editFechaPago,
        monto: numMonto
      });
      setEditDialogOpen(false);
      setEditingPayment(null);
      setFormSuccess('Pago editado exitosamente');
      showToast('Pago editado exitosamente', 'success');
      await fetchData();
    } catch (err: any) {
      console.error(err);
      setFormError(err.response?.data?.message || 'Error al editar el pago.');
      showToast('Error al editar el pago', 'error');
    }
  };

  const handleDeletePayment = async (id: number) => {
    showConfirmDialog(
      'Eliminar Pago',
      '¿Estás seguro de que quieres eliminar este pago? Esta acción no se puede deshacer.',
      async () => {
        try {
          await eliminarPago(id);
          setFormSuccess('Pago eliminado exitosamente');
          await fetchData();
          showToast('Pago eliminado exitosamente', 'success');
        } catch (err: any) {
          console.error(err);
          setFormError(err.response?.data?.message || 'Error al eliminar el pago.');
          showToast('Error al eliminar el pago', 'error');
        }
      }
    );
  };

  const handlePaymentsPageChange = (_event: unknown, newPage: number) => {
    setPaymentsPage(newPage);
  };

  const handlePaymentsRowsPerPageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setPaymentsRowsPerPage(parseInt(event.target.value, 10));
    setPaymentsPage(0);
  };

  const paginatedPayments = payments.slice(
    paymentsPage * paymentsRowsPerPage,
    paymentsPage * paymentsRowsPerPage + paymentsRowsPerPage
  );

  return (
    <Box sx={{ width: '100%' }}>
      {/* Encabezado */}
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" fontWeight="bold" color="#1e293b" sx={{ mb: 0.5, letterSpacing: '0.5px', lineHeight: { xs: 1.4, sm: 1.2 }, fontSize: { xs: '1.5rem', sm: '2.125rem' } }}>
          Registro de Cobros y Recaudación
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ letterSpacing: '0.3px' }}>
          Registra nuevos cobros en la calle y consulta tu historial de recaudación personal
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <TableSkeleton rows={8} columns={isAdmin ? 6 : 5} />
      ) : (
        <Grid container spacing={3}>
          {/* Formulario de registro de pago */}
          <Grid item xs={12} lg={4}>
            <Card sx={{ 
              borderRadius: 3, 
              boxShadow: '0 4px 20px rgba(0,0,0,0.08)', 
              border: '1px solid rgba(16, 185, 129, 0.1)', 
              borderTop: '5px solid #10b981',
              background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)'
            }}>
              <Box sx={{ p: { xs: 3, sm: 4 } }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 4 }}>
                  <Box sx={{ 
                    p: 1.5, 
                    borderRadius: 2, 
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    color: 'white',
                    boxShadow: '0 4px 15px rgba(16, 185, 129, 0.3)'
                  }}>
                    <Payment sx={{ fontSize: 24 }} />
                  </Box>
                  <Typography variant="h6" fontWeight="bold" color="#1e293b" sx={{ letterSpacing: '0.3px' }}>
                    Registrar Cobro Nuevo
                  </Typography>
                </Box>

                {formError && (
                  <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>
                    {formError}
                  </Alert>
                )}

                {formSuccess && (
                  <Alert severity="success" sx={{ mb: 3, borderRadius: 2 }}>
                    {formSuccess}
                  </Alert>
                )}

                <Box component="form" onSubmit={handleSubmit}>
                  <Grid container spacing={{ xs: 3, sm: 2.5 }}>
                    <Grid item xs={12}>
                      <TextField
                        select
                        label="Seleccionar Cliente"
                        fullWidth
                        required
                        value={prestamoId}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          setPrestamoId(value);
                          setSelectedLoan(loans.find(l => l.id === value) || null);
                          setSaldoPendiente(null);
                          if (value) {
                            setLoadingSaldo(true);
                            api.get(`/prestamos/${value}/saldo`)
                              .then((res) => setSaldoPendiente(parseFloat(res.data.saldo_pendiente)))
                              .catch(() => setSaldoPendiente(null))
                              .finally(() => setLoadingSaldo(false));
                          }
                        }}
                        disabled={formSubmitting}
                        sx={{ 
                          '& .MuiOutlinedInput-root': { 
                            borderRadius: 2,
                            minHeight: { xs: 48, sm: 'auto' }
                          } 
                        }}
                      >
                        <MenuItem value="">Seleccionar cliente...</MenuItem>
                        {loans.map((l) => (
                          <MenuItem key={l.id} value={l.id}>
                            {l.cliente_nombre} {l.cliente_apellido} (N º {l.id})
                          </MenuItem>
                        ))}
                      </TextField>
                    </Grid>

                    {selectedLoan && (
                      <Grid item xs={12}>
                        <Box sx={{ 
                          p: 2.5, 
                          borderRadius: 2, 
                          background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.05) 0%, rgba(99, 102, 241, 0.02) 100%)',
                          border: '1px solid rgba(99, 102, 241, 0.2)',
                          mb: 1
                        }}>
                          <Typography variant="subtitle2" fontWeight="bold" color="#6366f1" sx={{ mb: 1.5, letterSpacing: '0.3px' }}>
                            Información del Préstamo
                          </Typography>
                          <Grid container spacing={2}>
                            <Grid item xs={6} sm={3}>
                              <Typography variant="caption" color="#64748b" sx={{ display: 'block', mb: 0.5 }}>
                                Monto Total
                              </Typography>
                              <Typography variant="body2" fontWeight="600" color="#1e293b">
                                $ ${Number(selectedLoan.monto_total ?? selectedLoan.monto).toLocaleString('es-AR', { maximumFractionDigits: 0 })}
                              </Typography>
                            </Grid>
                            <Grid item xs={6} sm={3}>
                              <Typography variant="caption" color="#64748b" sx={{ display: 'block', mb: 0.5 }}>
                                Saldo Pendiente
                              </Typography>
                              <Typography variant="body2" fontWeight="700" color={saldoPendiente === 0 ? '#10b981' : '#ef4444'}>
                                {loadingSaldo ? 'Calculando...' : saldoPendiente !== null ? `$ ${saldoPendiente.toLocaleString('es-AR', { maximumFractionDigits: 0 })}` : '-'}
                              </Typography>
                            </Grid>
                            <Grid item xs={6} sm={3}>
                              <Typography variant="caption" color="#64748b" sx={{ display: 'block', mb: 0.5 }}>
                                Plan
                              </Typography>
                              <Typography variant="body2" fontWeight="600" color="#1e293b">
                                {selectedLoan.plan}
                              </Typography>
                            </Grid>
                            <Grid item xs={6} sm={3}>
                              <Typography variant="caption" color="#64748b" sx={{ display: 'block', mb: 0.5 }}>
                                Vencimiento
                              </Typography>
                              <Typography variant="body2" fontWeight="600" color="#1e293b">
                                {selectedLoan.fecha_vencimiento ? new Date(selectedLoan.fecha_vencimiento).toLocaleDateString('es-AR') : 'N/A'}
                              </Typography>
                            </Grid>
                          </Grid>
                        </Box>
                      </Grid>
                    )}

                    <Grid item xs={12}>
                      <TextField
                        label="Monto Cobrado"
                        fullWidth
                        required
                        type="number"
                        value={monto}
                        onChange={(e) => setMonto(e.target.value)}
                        disabled={formSubmitting}
                        helperText="Ingresa el monto que estás cobrando hoy"
                        InputProps={{
                          startAdornment: (
                            <InputAdornment position="start">
                              <AttachMoney sx={{ color: '#10b981' }} />
                            </InputAdornment>
                          ),
                        }}
                        sx={{ 
                          '& .MuiOutlinedInput-root': { 
                            borderRadius: 2,
                            minHeight: { xs: 48, sm: 'auto' }
                          } 
                        }}
                      />
                    </Grid>

                    <Grid item xs={12}>
                      <TextField
                        label="Fecha del Cobro"
                        fullWidth
                        required
                        type="date"
                        value={fechaPago}
                        onChange={(e) => setFechaPago(e.target.value)}
                        disabled={formSubmitting}
                        InputLabelProps={{ shrink: true }}
                        InputProps={{
                          startAdornment: (
                            <InputAdornment position="start">
                              <CalendarToday sx={{ color: '#10b981' }} />
                            </InputAdornment>
                          ),
                        }}
                        sx={{ 
                          '& .MuiOutlinedInput-root': { 
                            borderRadius: 2,
                            minHeight: { xs: 48, sm: 'auto' }
                          } 
                        }}
                      />
                    </Grid>

                    <Grid item xs={12}>
                      <Button
                        type="submit"
                        variant="contained"
                        fullWidth
                        disabled={formSubmitting}
                        sx={{
                          py: 1.5,
                          fontWeight: 'bold',
                          background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                          '&:hover': { 
                            background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                            transform: 'translateY(-2px)',
                            boxShadow: '0 6px 16px rgba(16, 185, 129, 0.35)',
                            transition: 'all 0.3s ease'
                          },
                          boxShadow: '0 4px 12px rgba(16, 185, 129, 0.25)',
                          letterSpacing: '0.3px'
                        }}
                      >
                        {formSubmitting ? 'Registrando...' : 'Registrar Cobro'}
                      </Button>
                    </Grid>
                  </Grid>
                </Box>
              </Box>
            </Card>
          </Grid>

          {/* Historial de cobros personales */}
          <Grid item xs={12} lg={8}>
            <Card sx={{ 
              borderRadius: 3, 
              boxShadow: '0 4px 20px rgba(0,0,0,0.08)', 
              border: '1px solid rgba(16, 185, 129, 0.1)', 
              overflow: 'hidden',
              background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)'
            }}>
              <Box sx={{ 
                p: 3, 
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', 
                borderBottom: '1px solid rgba(16, 185, 129, 0.2)' 
              }}>
                <Typography variant="h6" fontWeight="bold" color="white" sx={{ letterSpacing: '0.3px' }}>
                  Mi Recaudación Personal Reciente
                </Typography>
                <Typography variant="caption" color="rgba(255, 255, 255, 0.8)" sx={{ letterSpacing: '0.3px' }}>
                  Historial de cobros que has registrado tú en el sistema
                </Typography>
              </Box>

              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table sx={{ minWidth: { xs: 500, sm: 650 } }}>
                  <TableHead sx={{ bgcolor: 'rgba(16, 185, 129, 0.05)' }}>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 'bold', color: '#475569', letterSpacing: '0.3px', display: { xs: 'none', sm: 'table-cell' } }}>Cobro ID</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', color: '#475569', letterSpacing: '0.3px' }}>Cliente</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', color: '#475569', letterSpacing: '0.3px', display: { xs: 'none', sm: 'table-cell' } }}>ID Préstamo</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', color: '#475569', letterSpacing: '0.3px' }}>Monto Cobrado</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', color: '#475569', letterSpacing: '0.3px' }}>Fecha de Cobro</TableCell>
                      {isAdmin && (
                        <TableCell sx={{ fontWeight: 'bold', color: '#475569', letterSpacing: '0.3px' }} align="center">Acciones</TableCell>
                      )}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {payments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={isAdmin ? { xs: 4, sm: 6 } : { xs: 4, sm: 5 }} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                          Aún no has registrado ningún cobro hoy.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedPayments.map((p) => (
                        <TableRow key={p.id} sx={{
                          '&:hover': {
                            bgcolor: 'rgba(16, 185, 129, 0.05)',
                            transition: 'background-color 0.2s'
                          },
                          borderBottom: '1px solid rgba(16, 185, 129, 0.1)'
                        }}>
                          <TableCell sx={{ fontWeight: 600, color: '#10b981', letterSpacing: '0.3px', display: { xs: 'none', sm: 'table-cell' } }}>{p.id}</TableCell>
                          <TableCell sx={{ fontWeight: 500, color: '#1e293b', letterSpacing: '0.3px' }}>
                            {p.cliente_nombre && p.cliente_apellido
                              ? `${p.cliente_nombre} ${p.cliente_apellido}`
                              : 'Cliente'}
                          </TableCell>
                          <TableCell sx={{ color: '#64748b', letterSpacing: '0.3px', display: { xs: 'none', sm: 'table-cell' } }}>N º {p.prestamo_id}</TableCell>
                          <TableCell sx={{ fontWeight: 'bold', color: '#10b981', letterSpacing: '0.3px' }}>
                            +$ {new Intl.NumberFormat('es-AR', { useGrouping: true, maximumFractionDigits: 0 }).format(Number(p.monto))}
                          </TableCell>
                          <TableCell sx={{ letterSpacing: '0.3px' }}>{formatDateDisplay(p.fecha_pago)}</TableCell>
                          {isAdmin && (
                            <TableCell align="center">
                              <IconButton 
                                onClick={() => handleEditPayment(p)} 
                                size="small" 
                                sx={{ 
                                  color: '#6366f1',
                                  bgcolor: 'rgba(99, 102, 241, 0.1)',
                                  '&:hover': { 
                                    bgcolor: 'rgba(99, 102, 241, 0.2)',
                                    transform: 'scale(1.1)',
                                    transition: 'all 0.2s'
                                  }
                                }}
                              >
                                <Edit fontSize="small" />
                              </IconButton>
                              <IconButton 
                                onClick={() => handleDeletePayment(p.id)} 
                                size="small" 
                                sx={{ 
                                  color: '#ef4444',
                                  bgcolor: 'rgba(239, 68, 68, 0.1)',
                                  '&:hover': { 
                                    bgcolor: 'rgba(239, 68, 68, 0.2)',
                                    transform: 'scale(1.1)',
                                    transition: 'all 0.2s'
                                  }
                                }}
                              >
                                <Delete fontSize="small" />
                              </IconButton>
                            </TableCell>
                          )}
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
              <TablePagination
                rowsPerPageOptions={[5, 10, 25, 50]}
                component="div"
                count={payments.length}
                rowsPerPage={paymentsRowsPerPage}
                page={paymentsPage}
                onPageChange={handlePaymentsPageChange}
                onRowsPerPageChange={handlePaymentsRowsPerPageChange}
                labelRowsPerPage="Filas por página:"
                labelDisplayedRows={({ from, to, count }) => `${from}-${to} de ${count}`}
                sx={{
                  borderBottom: '1px solid rgba(16, 185, 129, 0.1)',
                  '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': {
                    fontSize: { xs: '0.75rem', sm: '0.875rem' }
                  }
                }}
              />
            </Card>
          </Grid>
        </Grid>
      )}

      {/* Dialogo para editar pago */}
      <Dialog open={editDialogOpen} onClose={() => setEditDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Editar Pago {editingPayment?.id}</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <TextField
              fullWidth
              label="Monto"
              type="number"
              value={editMonto}
              onChange={(e) => setEditMonto(e.target.value)}
              margin="normal"
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <AttachMoney />
                  </InputAdornment>
                ),
              }}
            />
            <TextField
              fullWidth
              label="Fecha de Pago"
              type="date"
              value={editFechaPago}
              onChange={(e) => setEditFechaPago(e.target.value)}
              margin="normal"
              InputLabelProps={{ shrink: true }}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditDialogOpen(false)}>Cancelar</Button>
          <Button onClick={handleSaveEdit} variant="contained" color="primary">
            Guardar
          </Button>
        </DialogActions>
      </Dialog>
      
      <Toast
        open={toast.open}
        message={toast.message}
        severity={toast.severity}
        onClose={handleCloseToast}
      />
      
      <ConfirmDialog
        open={confirmDialog.open}
        title={confirmDialog.title}
        message={confirmDialog.message}
        onConfirm={confirmDialog.onConfirm}
        onCancel={handleCloseConfirmDialog}
        severity="warning"
      />
    </Box>
  );
};

export default CollectionPage;
