import React, { useState, useEffect, useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { trpc } from '@/lib/trpc';
import { toast } from 'sonner';
import { useLocation } from 'wouter';
import { useAuth } from '@/_core/hooks/useAuth';
import { getLoginUrl } from '@/const';
import { getReviewRequestErrorMessage } from '@/lib/emailDeliveryError';
import { getDeliveryErrorDetails } from '@/lib/emailDeliveryError';
import { downloadCsv } from '@/lib/csvExport';
import { buildGoogleCalendarBookingUrl } from '@/lib/googleCalendar';
import { Loader2, Trash2 } from 'lucide-react';
import ScheduleCalendar from '@/components/ScheduleCalendar';
import BookingCalendar from '@/components/BookingCalendar';
import ClientMemoryPanel from '@/components/ClientMemoryPanel';
import AnnouncementManager from '@/components/AnnouncementManager';
import ServiceManager from '@/components/ServiceManager';
import ReviewRequestTemplateEditor from '@/components/ReviewRequestTemplateEditor';
import ManualDepositSettingsEditor from '@/components/ManualDepositSettingsEditor';
import BookingReminderSettingsEditor from '@/components/BookingReminderSettingsEditor';
import CrmManager from '@/components/CrmManager';
import BookingEmailHistory from '@/components/BookingEmailHistory';
import { Pagination, PaginationContent, PaginationItem, PaginationLink } from '@/components/ui/pagination';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Tab = 'bookings' | 'calendar' | 'schedule' | 'services' | 'reviews' | 'clients' | 'news' | 'crm' | 'payment' | 'settings';
type BookingStatusFilter = 'all' | 'pending' | 'confirmed' | 'completed' | 'declined' | 'cancelled';
type BookingView = 'active' | 'archive' | 'all';
type BookingSort = 'appointmentAsc' | 'appointmentDesc' | 'newest' | 'statusAsc';
type ReviewRequestStatusFilter = 'all' | 'awaiting' | 'received';
type ReviewRequestSort = 'sentDesc' | 'sentAsc' | 'receivedDesc';

function getInitialTab(): Tab {
  if (typeof window === 'undefined') return 'bookings';
  const tab = new URLSearchParams(window.location.search).get('section');
  return tab === 'calendar' || tab === 'schedule' || tab === 'services' || tab === 'reviews' || tab === 'clients' || tab === 'news' || tab === 'crm' || tab === 'payment' || tab === 'settings' ? tab : 'bookings';
}

const labelStyle: React.CSSProperties = {
  fontFamily: "'Inter', sans-serif",
  fontSize: '0.6875rem',
  fontWeight: 500,
  letterSpacing: '0.15em',
  textTransform: 'uppercase' as const,
  color: 'hsl(var(--muted-foreground))',
};

const cardStyle: React.CSSProperties = {
  backgroundColor: 'hsl(var(--card))',
  border: '1px solid hsl(var(--border))',
  padding: '1.5rem',
  position: 'relative' as const,
};

function bookingStatusLabel(status: string, language: string) {
  if (language === 'ru') {
    if (status === 'pending') return 'Новая заявка';
    if (status === 'confirmed') return 'Запланировано';
    if (status === 'completed') return 'Завершено';
    if (status === 'cancelled') return 'Отменено клиентом';
    return 'Отклонено';
  }
  if (status === 'pending') return 'New request';
  if (status === 'confirmed') return 'Scheduled';
  if (status === 'completed') return 'Completed';
  if (status === 'cancelled') return 'Cancelled by client';
  return 'Declined';
}

const statusColors: Record<string, string> = {
  pending: 'hsl(35, 60%, 50%)',
  confirmed: 'hsl(142, 50%, 40%)',
  completed: 'hsl(207, 55%, 48%)',
  declined: 'hsl(0, 60%, 50%)',
  cancelled: 'hsl(0, 0%, 48%)',
};

function DepositReceiptPreview({ bookingId, language }: { bookingId: number; language: string }) {
  const { data: url } = trpc.admin.manualDepositReceiptUrl.useQuery({ bookingId });
  const [open, setOpen] = useState(false);
  if (!url) return <p style={{ ...labelStyle, margin: '0.75rem 0 0', fontSize: '0.5625rem' }}>{language === 'ru' ? 'Загружаю чек...' : 'Loading receipt...'}</p>;
  return <>
    <button type="button" onClick={() => setOpen(true)} style={{ display: 'inline-flex', marginTop: '0.75rem', padding: 0, color: 'var(--gold-mid)', fontSize: '0.75rem', textDecoration: 'underline', textUnderlineOffset: '0.2rem', border: 'none', background: 'transparent', cursor: 'zoom-in' }}>{language === 'ru' ? 'Увеличить чек' : 'Enlarge receipt'}</button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-3xl p-5 bg-background text-foreground">
        <DialogHeader><DialogTitle style={{ fontFamily: "'Playfair Display', serif", fontStyle: 'italic' }}>{language === 'ru' ? 'Чек предоплаты' : 'Deposit receipt'}</DialogTitle></DialogHeader>
        <a href={url} target="_blank" rel="noreferrer" title={language === 'ru' ? 'Открыть оригинал в новой вкладке' : 'Open original in a new tab'} style={{ display: 'block', cursor: 'zoom-in' }}>
          <img src={url} alt={language === 'ru' ? 'Загруженный клиентом чек предоплаты' : 'Client uploaded deposit receipt'} style={{ width: '100%', maxHeight: '72vh', objectFit: 'contain', border: '1px solid hsl(var(--border))', background: 'hsl(var(--secondary))' }} />
        </a>
        <p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{language === 'ru' ? 'Нажмите на изображение, чтобы открыть оригинал.' : 'Click the image to open the original.'}</p>
      </DialogContent>
    </Dialog>
  </>;
}

export default function AdminDashboard() {
  const { language } = useLanguage();
  const [, setLocation] = useLocation();
  const { user, isAuthenticated, logout, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>(getInitialTab);
  const [bookingView, setBookingView] = useState<BookingView>('active');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<BookingStatusFilter>('all');
  const [bookingSort, setBookingSort] = useState<BookingSort>('appointmentAsc');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingPage, setBookingPage] = useState(1);
  const [reviewRequestStatusFilter, setReviewRequestStatusFilter] = useState<ReviewRequestStatusFilter>('all');
  const [reviewRequestSort, setReviewRequestSort] = useState<ReviewRequestSort>('sentDesc');
  const [reviewRequestPage, setReviewRequestPage] = useState(1);
  const [clientSearch, setClientSearch] = useState('');
  const [bonusOnlyClients, setBonusOnlyClients] = useState(false);
  const [loyaltyOnlyClients, setLoyaltyOnlyClients] = useState(false);
  const [clientSort, setClientSort] = useState<'none' | 'visitsDesc'>('none');
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [manualClientForm, setManualClientForm] = useState({ name: '', phone: '', email: '', birthday: '', instagram: '', stylistNotes: '' });
  const [adminBookingSearch, setAdminBookingSearch] = useState('');
  const [adminBookingForm, setAdminBookingForm] = useState({ clientId: '', serviceIds: [] as number[], bookingDate: new Date().toISOString().slice(0, 10), bookingTime: '10:00', comment: '' });
  const [rescheduleBookingId, setRescheduleBookingId] = useState<number | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleNote, setRescheduleNote] = useState('');
  const [completeBookingId, setCompleteBookingId] = useState<number | null>(null);
  const [editingReviewId, setEditingReviewId] = useState<number | null>(null);
  const [editingReviewRating, setEditingReviewRating] = useState(5);
  const [editingReviewText, setEditingReviewText] = useState('');
  const [editingServicesBookingId, setEditingServicesBookingId] = useState<number | null>(null);
  const [editingServiceIds, setEditingServiceIds] = useState<number[]>([]);
  const [finalPriceAmd, setFinalPriceAmd] = useState('');
  const [completionNote, setCompletionNote] = useState('');
  const [editingFinalPriceBookingId, setEditingFinalPriceBookingId] = useState<number | null>(null);
  const [editFinalPriceVal, setEditFinalPriceVal] = useState('');
  const [deleteBookingId, setDeleteBookingId] = useState<number | null>(null);
  const [lastReviewRequestBookingId, setLastReviewRequestBookingId] = useState<number | null>(null);
  const utils = trpc.useUtils();
  const { data: bookings, isLoading: bookingsLoading, isError: bookingsError, refetch: refetchBookings } = trpc.admin.bookings.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const todayStr = new Date().toISOString().slice(0, 10);
  const defaultStartStr = new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10);
  const [trendStartDate, setTrendStartDate] = useState(defaultStartStr);
  const [trendEndDate, setTrendEndDate] = useState(todayStr);

  const { data: todaySummary } = trpc.admin.today.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: customTrendData, isLoading: customTrendLoading } = trpc.admin.customFinancialTrend.useQuery({
    startDate: trendStartDate,
    endDate: trendEndDate,
  }, {
    enabled: isAuthenticated && user?.role === 'admin' && Boolean(trendStartDate && trendEndDate),
  });
  const { data: weeklyBookingStats } = trpc.admin.weeklyBookingStats.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: emailDeliveryErrors } = trpc.admin.emailDeliveryErrors.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: homepageTheme } = trpc.admin.homepageTheme.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const saveHomepageThemeMutation = trpc.admin.saveHomepageTheme.useMutation({
    onSuccess: async () => {
      await utils.admin.homepageTheme.invalidate();
      await utils.homepage.theme.invalidate();
      toast.success(language === 'ru' ? 'Главная тема сохранена для всех посетителей' : 'Homepage theme saved for all visitors');
    },
    onError: () => toast.error(language === 'ru' ? 'Не удалось сохранить тему' : 'Could not save homepage theme'),
  });
  const { data: bookingPageData, isLoading: bookingPageLoading, isError: bookingPageError } = trpc.admin.bookingPage.useQuery({
    page: bookingPage,
    pageSize: 15,
    view: bookingView,
    status: bookingStatusFilter,
    search: bookingSearch.trim() || undefined,
    sort: bookingSort,
  }, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: allReviews, refetch: refetchReviews } = trpc.admin.reviews.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: reviewRequestPageData, isLoading: reviewRequestsLoading, isError: reviewRequestsError } = trpc.admin.reviewRequestPage.useQuery({
    page: reviewRequestPage,
    pageSize: 15,
    status: reviewRequestStatusFilter,
    sort: reviewRequestSort,
  }, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: reviewRequestStats } = trpc.admin.reviewRequestStats.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: clientDirectory, isLoading: clientDirectoryLoading } = trpc.admin.clientDirectory.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: clientStats } = trpc.admin.clientStats.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: managedServices } = trpc.admin.services.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === 'admin',
  });
  const { data: openDates } = trpc.availability.dates.useQuery();
  const rescheduleTarget = useMemo(() => (bookings ?? []).find(booking => booking.id === rescheduleBookingId) ?? null, [bookings, rescheduleBookingId]);
  const rescheduleSlotsInput = useMemo(() => ({
    date: rescheduleDate || '1970-01-01',
    durationMinutes: Math.max(rescheduleTarget?.totalDurationMinutes || 30, 1),
    bookingId: rescheduleTarget?.id || 0,
  }), [rescheduleDate, rescheduleTarget?.id, rescheduleTarget?.totalDurationMinutes]);
  const { data: rescheduleSlots, isLoading: rescheduleSlotsLoading } = trpc.admin.rescheduleSlots.useQuery(rescheduleSlotsInput, {
    enabled: Boolean(rescheduleTarget && rescheduleDate),
  });
  const hasSelectedRescheduleSlot = Boolean(rescheduleTime && rescheduleSlots?.includes(rescheduleTime));
  const refreshBookingLists = () => {
    void refetchBookings();
    void utils.admin.bookingPage.invalidate();
    void utils.admin.today.invalidate();
    void utils.admin.weeklyBookingStats.invalidate();
    void utils.admin.emailDeliveryErrors.invalidate();
  };
  const refreshReviewRequests = () => {
    void utils.admin.reviewRequestPage.invalidate();
    void utils.admin.reviewRequestStats.invalidate();
  };

  const confirmMutation = trpc.admin.confirmBooking.useMutation({
    onSuccess: () => { toast.success(language === 'ru' ? 'Подтверждено' : 'Confirmed'); refreshBookingLists(); },
    onError: (e) => toast.error(e.message),
  });
  const declineMutation = trpc.admin.declineBooking.useMutation({
    onSuccess: () => { toast.success(language === 'ru' ? 'Отклонено' : 'Declined'); refreshBookingLists(); },
    onError: (e) => toast.error(e.message),
  });
  const requestReviewMutation = trpc.admin.requestReview.useMutation({
    onSuccess: (_data, variables) => {
      setLastReviewRequestBookingId(variables.id);
      toast.success(language === 'ru' ? 'Письмо с просьбой оставить отзыв отправлено' : 'Review request email sent');
      refreshReviewRequests();
    },
    onError: (e) => toast.error(getReviewRequestErrorMessage(e.message, language as 'ru' | 'en')),
  });
  const publishReviewMutation = trpc.admin.publishReview.useMutation({
    onSuccess: () => { toast.success(language === 'ru' ? 'Обновлено' : 'Updated'); refetchReviews(); },
    onError: (e) => toast.error(e.message),
  });
  const updateReviewMutation = trpc.admin.updateReview.useMutation({
    onSuccess: () => { toast.success(language === 'ru' ? 'Отзыв сохранён' : 'Review saved'); setEditingReviewId(null); refetchReviews(); },
    onError: (e) => toast.error(e.message),
  });
  const rescheduleMutation = trpc.admin.rescheduleBooking.useMutation({
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Визит перенесён, история сохранена' : 'Visit rescheduled and history saved');
      setRescheduleBookingId(null); setRescheduleDate(''); setRescheduleTime(''); setRescheduleNote(''); refreshBookingLists();
    },
    onError: (e) => toast.error(e.message),
  });
  const completeMutation = trpc.admin.completeBooking.useMutation({
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Визит отмечен как завершённый' : 'Visit marked as complete');
      setCompleteBookingId(null); setFinalPriceAmd(''); setCompletionNote(''); refreshBookingLists();
    },
    onError: (e) => toast.error(e.message),
  });
  const updateBookingServicesMutation = trpc.admin.updateBookingServices.useMutation({
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Услуги визита обновлены' : 'Visit services updated');
      setEditingServicesBookingId(null);
      setEditingServiceIds([]);
      refreshBookingLists();
    },
    onError: (e) => toast.error(e.message),
  });
  const updateFinalPriceMutation = trpc.admin.updateBookingFinalPrice.useMutation({
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Финальная оплата обновлена' : 'Final payment updated');
      setEditingFinalPriceBookingId(null);
      setEditFinalPriceVal('');
      refreshBookingLists();
      utils.admin.today.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const createClientMutation = trpc.admin.createClient.useMutation({
    onSuccess: (data) => {
      setManualClientForm({ name: '', phone: '', email: '', birthday: '', instagram: '', stylistNotes: '' });
      setSelectedClientId(data.client.id);
      void utils.admin.clientDirectory.invalidate();
      void utils.admin.clientStats.invalidate();
      toast.success(language === 'ru' ? (data.created ? 'Клиент добавлен' : 'Профиль клиента обновлён') : (data.created ? 'Client added' : 'Client profile updated'));
    },
    onError: (e) => toast.error(e.message),
  });
  const redeemLoyaltyRewardMutation = trpc.admin.redeemLoyaltyReward.useMutation({
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Бонус списан' : 'Reward redeemed');
      void utils.admin.clientDirectory.invalidate();
      void utils.admin.clientStats.invalidate();
      if (selectedClientId) void utils.admin.clientMemory.invalidate({ clientId: selectedClientId });
    },
    onError: (e) => toast.error(e.message),
  });
  const createAdminBookingMutation = trpc.admin.createBooking.useMutation({
    onSuccess: (booking) => {
      toast.success(language === 'ru' ? 'Запись добавлена и подтверждена' : 'Booking added and confirmed');
      setAdminBookingForm(current => ({ ...current, clientId: '', serviceIds: [], comment: '' }));
      setAdminBookingSearch('');
      refreshBookingLists();
      void utils.admin.clientDirectory.invalidate();
      void utils.admin.clientStats.invalidate();
      window.open(buildGoogleCalendarBookingUrl(booking), '_blank', 'noopener,noreferrer');
    },
    onError: (e) => toast.error(e.message),
  });
  const deleteBookingMutation = trpc.admin.deleteBooking.useMutation({
    onSuccess: (data) => {
      setDeleteBookingId(null);
      setSelectedClientId(null);
      toast.success(language === 'ru'
        ? (data.deletedClientProfile ? 'Запись и пустой профиль клиента удалены' : 'Запись удалена')
        : (data.deletedClientProfile ? 'Booking and empty client profile deleted' : 'Booking deleted'));
      refreshBookingLists();
      refetchReviews();
      refreshReviewRequests();
    },
    onError: (e) => toast.error(e.message),
  });
  const batchResendEmailFailuresMutation = trpc.admin.batchResendEmailFailures.useMutation({
    onSuccess: (data) => {
      toast.success(language === 'ru'
        ? `Повторно отправлено: ${data.sent}; пропущено: ${data.skipped}; осталось ошибок: ${data.remaining}${data.limited ? ' — повторите действие для следующей части' : ''}`
        : `Resent: ${data.sent}; skipped: ${data.skipped}; remaining errors: ${data.remaining}${data.limited ? ' — run it again for the next batch' : ''}`);
      refreshBookingLists();
    },
    onError: (e) => toast.error(e.message),
  });
  const manualDepositStatusMutation = trpc.admin.updateManualDepositStatus.useMutation({
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Статус предоплаты обновлён' : 'Deposit status updated');
      refreshBookingLists();
    },
    onError: (e) => toast.error(e.message),
  });
  const invalidReceiptMutation = trpc.admin.declineBookingForInvalidReceipt.useMutation({
    onSuccess: () => {
      toast.success(language === 'ru' ? 'Заявка отклонена: чек недействителен' : 'Booking declined: receipt is invalid');
      refreshBookingLists();
    },
    onError: (e) => toast.error(e.message),
  });

  const selectTab = (tab: Tab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', tab === 'bookings' ? '/admin' : `/admin?section=${tab}`);
    }
  };

  useEffect(() => {
    if (!loading && (!isAuthenticated || user?.role !== 'admin')) setLocation('/');
  }, [isAuthenticated, user, loading, setLocation]);

  useEffect(() => setBookingPage(1), [bookingView, bookingStatusFilter, bookingSort, bookingSearch]);
  useEffect(() => setReviewRequestPage(1), [reviewRequestStatusFilter, reviewRequestSort]);

  const visibleBookings = bookingPageData?.items ?? [];
  const visibleReviewRequests = reviewRequestPageData?.items ?? [];
  const adminBookingClients = useMemo(() => {
    const query = adminBookingSearch.trim().toLowerCase();
    return (clientDirectory ?? []).filter(client => !query || [client.name, client.phone, client.email ?? ''].some(value => value.toLowerCase().includes(query))).slice(0, 30);
  }, [adminBookingSearch, clientDirectory]);
  const selectedAdminBookingClient = (clientDirectory ?? []).find(client => String(client.id) === adminBookingForm.clientId);
  const bookingPageCount = Math.max(1, Math.ceil((bookingPageData?.total ?? 0) / (bookingPageData?.pageSize ?? 15)));
  const reviewRequestPageCount = Math.max(1, Math.ceil((reviewRequestPageData?.total ?? 0) / (reviewRequestPageData?.pageSize ?? 15)));

  useEffect(() => {
    if (bookingPage > bookingPageCount) setBookingPage(bookingPageCount);
  }, [bookingPage, bookingPageCount]);
  useEffect(() => {
    if (reviewRequestPage > reviewRequestPageCount) setReviewRequestPage(reviewRequestPageCount);
  }, [reviewRequestPage, reviewRequestPageCount]);

  const exportBookingsCsv = () => {
    downloadCsv('hairstyle-laboratory-bookings.csv', visibleBookings.map(booking => ({
      reference: booking.referenceNumber,
      client_name: booking.clientName,
      phone: booking.clientPhone,
      email: booking.clientEmail,
      services: booking.serviceSummary || booking.serviceName,
      booking_date: booking.bookingDate,
      booking_time: booking.bookingTime,
      duration_minutes: booking.totalDurationMinutes,
      price_amd: booking.totalPriceSummary,
      status: booking.status,
      created_at: new Date(booking.createdAt).toISOString(),
    })));
    toast.success(language === 'ru' ? 'CSV-файл с заявками скачан' : 'Bookings CSV downloaded');
  };

  const exportReviewRequestsCsv = () => {
    const stats = reviewRequestStats ?? { sent: 0, received: 0, awaiting: 0 };
    downloadCsv('hairstyle-laboratory-review-requests.csv', [
      { report_type: 'summary', sent: stats.sent, received: stats.received, awaiting: stats.awaiting },
      ...visibleReviewRequests.map(request => ({
        report_type: 'review_request',
        reference: request.referenceNumber,
        client_name: request.clientName,
        email: request.recipientEmail,
        sent_at: new Date(request.sentAt).toISOString(),
        status: request.status,
        review_received_at: request.reviewCreatedAt ? new Date(request.reviewCreatedAt).toISOString() : '',
        rating: request.rating ?? '',
      })),
    ]);
    toast.success(language === 'ru' ? 'CSV-файл со статистикой скачан' : 'Review statistics CSV downloaded');
  };

  const exportEmailErrorsCsv = () => {
    const rows = emailDeliveryErrors ?? [];
    if (rows.length === 0) {
      toast.message(language === 'ru' ? 'Неразрешённых ошибок email сейчас нет.' : 'There are no unresolved email errors right now.');
      return;
    }
    downloadCsv('hairstyle-laboratory-email-errors.csv', rows.map(error => {
      const details = getDeliveryErrorDetails(error.errorMessage, language as 'ru' | 'en');
      return {
        reference: error.referenceNumber,
        client_name: error.clientName,
        client_email: error.clientEmail,
        booking_date: error.bookingDate,
        booking_time: error.bookingTime,
        services: error.services,
        notification_type: error.notificationType,
        error_category: details.category,
        error_reason: details.title,
        error_explanation: details.description,
        technical_error: error.errorMessage,
        failed_at: new Date(error.failedAt).toISOString(),
      };
    }));
    toast.success(language === 'ru' ? 'CSV-файл с ошибками email скачан' : 'Email errors CSV downloaded');
  };

  const visibleClientDirectory = useMemo(() => {
    const normalizedSearch = clientSearch.trim().toLocaleLowerCase();
    const filteredClients = (clientDirectory ?? []).filter(client => {
      const matchesSearch = !normalizedSearch || [client.name, client.phone, client.email ?? '']
        .some(value => value.toLocaleLowerCase().includes(normalizedSearch));
      const matchesBonusFilter = !bonusOnlyClients || client.loyaltyRewardAvailable > 0;
      const matchesLoyaltyFilter = !loyaltyOnlyClients || client.loyaltyRegistered;
      return matchesSearch && matchesBonusFilter && matchesLoyaltyFilter;
    });
    if (clientSort === 'visitsDesc') {
      return [...filteredClients].sort((a, b) => (b.loyaltyVisitCount ?? 0) - (a.loyaltyVisitCount ?? 0));
    }
    return filteredClients;
  }, [bonusOnlyClients, clientDirectory, clientSearch, clientSort, loyaltyOnlyClients]);

  if (loading) return (
    <div style={{ minHeight: '100vh', backgroundColor: 'hsl(var(--background))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <p style={labelStyle}>{language === 'ru' ? 'Загрузка...' : 'Loading...'}</p>
    </div>
  );

  if (!isAuthenticated) return (
    <div style={{ minHeight: '100vh', backgroundColor: 'hsl(var(--background))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ ...labelStyle, marginBottom: '1.5rem' }}>{language === 'ru' ? 'Требуется вход' : 'Login required'}</p>
        <button className="btn-primary" onClick={() => window.location.href = getLoginUrl()}>{language === 'ru' ? 'Войти' : 'Login'}</button>
      </div>
    </div>
  );

  if (user?.role !== 'admin') return null;

  const pending = bookings?.filter(b => b.status === 'pending') ?? [];
  const confirmed = bookings?.filter(b => b.status === 'confirmed') ?? [];
  const completed = bookings?.filter(b => b.status === 'completed' || Boolean(b.completedAt)) ?? [];
  const declined = bookings?.filter(b => b.status === 'declined') ?? [];

  const tabs: { id: Tab; label: string; description: string; count?: number }[] = [
    { id: 'bookings', label: language === 'ru' ? 'Заявки' : 'Bookings', description: language === 'ru' ? 'Новые и подтверждённые визиты' : 'New and confirmed visits', count: bookings?.length ?? 0 },
    { id: 'calendar', label: language === 'ru' ? 'Календарь' : 'Calendar', description: language === 'ru' ? 'Запланированные и завершённые визиты' : 'Scheduled and completed visits', count: confirmed.length + completed.length },
    { id: 'schedule', label: language === 'ru' ? 'Доступность' : 'Availability', description: language === 'ru' ? 'Открытые дни для записи' : 'Open days for booking' },
    { id: 'services', label: language === 'ru' ? 'Услуги' : 'Services', description: language === 'ru' ? 'Прайс-лист и каталог' : 'Price list and catalog' },
    { id: 'reviews', label: language === 'ru' ? 'Отзывы' : 'Reviews', description: language === 'ru' ? 'Модерация обратной связи' : 'Feedback moderation', count: allReviews?.length ?? 0 },
    { id: 'clients', label: language === 'ru' ? 'Клиенты' : 'Clients', description: language === 'ru' ? 'Память о клиенте' : 'Client memory' },
    { id: 'news', label: language === 'ru' ? 'Новости' : 'Notices', description: language === 'ru' ? 'Новости и отпуск' : 'News and vacation' },
    { id: 'crm', label: language === 'ru' ? 'CRM' : 'CRM', description: language === 'ru' ? 'Рассылки, баннеры и шаблоны' : 'Campaigns, banners, and templates' },
    { id: 'payment', label: language === 'ru' ? 'Предоплата' : 'Deposit', description: language === 'ru' ? 'Реквизиты, чеки и политика' : 'Details, receipts, and policy' },
    { id: 'settings', label: language === 'ru' ? 'Настройки' : 'Settings', description: language === 'ru' ? 'Время email-напоминаний' : 'Email reminder timing' },
  ];

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '0.75rem 0', backgroundColor: 'transparent',
    border: 'none', borderBottom: '1px solid hsl(var(--border))',
    fontFamily: "'Inter', sans-serif", fontSize: '0.875rem',
    color: 'hsl(var(--foreground))', outline: 'none',
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'hsl(var(--background))' }}>
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, backgroundColor: 'rgba(17,19,24,0.97)', backdropFilter: 'blur(12px)', borderBottom: '1px solid hsl(var(--border))' }}>
        <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '4rem' }}>
          <button onClick={() => setLocation('/')} style={{ ...labelStyle, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>Hairstyle Laboratory</button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{user?.name}</p>
            <button className="btn-ghost" onClick={logout} style={{ fontSize: '0.5625rem' }}>{language === 'ru' ? 'Выйти' : 'Logout'}</button>
          </div>
        </div>
      </div>

      <div className="container" style={{ paddingTop: '6rem', paddingBottom: '4rem' }}>
        <div style={{ marginBottom: '2.5rem' }}>
          <p style={{ ...labelStyle, marginBottom: '0.75rem', color: 'var(--gold-mid)' }}>Isaac / Admin</p>
          <h2 style={{ fontStyle: 'italic', marginBottom: 0 }}>{language === 'ru' ? 'Панель управления' : 'Dashboard'}</h2>
          <p style={{ margin: '0.75rem 0 0', maxWidth: '40rem', color: 'hsl(var(--muted-foreground))', fontSize: '0.875rem', lineHeight: 1.6 }}>
            {language === 'ru' ? 'Управляйте заявками, расписанием и отзывами в одном понятном рабочем пространстве.' : 'Manage bookings, availability, and feedback from one clear workspace.'}
          </p>
          <button type="button" className="btn-primary" onClick={() => selectTab('crm')} style={{ marginTop: '1rem', fontSize: '0.625rem' }}>
            {language === 'ru' ? 'Открыть CRM и рассылки' : 'Open CRM and campaigns'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(10rem, 1fr))', gap: '1rem', marginBottom: '2.5rem' }}>
          {[
            { label: language === 'ru' ? 'Новые' : 'New', count: pending.length, color: statusColors.pending },
            { label: language === 'ru' ? 'Запланировано' : 'Scheduled', count: confirmed.length, color: statusColors.confirmed },
            { label: language === 'ru' ? 'Завершено' : 'Completed', count: completed.length, color: statusColors.completed },
            { label: language === 'ru' ? 'Отклонено' : 'Declined', count: declined.length, color: statusColors.declined },
          ].map(stat => (
            <div key={stat.label} style={{ ...cardStyle, textAlign: 'center' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '2px', backgroundColor: stat.color, opacity: 0.6 }} />
              <p style={{ fontFamily: "'Playfair Display', serif", fontSize: '2.5rem', fontWeight: 800, color: stat.color, margin: '0 0 0.25rem' }}>{stat.count}</p>
              <p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{stat.label}</p>
            </div>
          ))}
        </div>

        <section style={{ ...cardStyle, marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <div><p style={{ ...labelStyle, margin: '0 0 0.35rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Операционный обзор' : 'Operational overview'}</p><h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? `Сегодня · ${todaySummary?.date ?? '…'}` : `Today · ${todaySummary?.date ?? '…'}`}</h3></div>
            <p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{language === 'ru' ? `${todaySummary?.pendingCount ?? 0} ожидают · ${todaySummary?.confirmedCount ?? 0} подтверждено` : `${todaySummary?.pendingCount ?? 0} pending · ${todaySummary?.confirmedCount ?? 0} confirmed`}</p>
          </div>
          {(() => {
            const sum = todaySummary as { todayRevenueAmd?: number; prevRevenueAmd?: number; revenueChangePercent?: number; completedCount?: number; dailyTrend?: Array<{ date: string; revenueAmd: number; completedCount: number }> };
            const rev = sum?.todayRevenueAmd ?? 0;
            const prevRev = sum?.prevRevenueAmd ?? 0;
            const change = sum?.revenueChangePercent ?? 0;
            const trend = sum?.dailyTrend ?? [];
            const maxRev = Math.max(...trend.map(t => t.revenueAmd), 1000);
            return (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))', gap: '1.25rem', marginBottom: '1.25rem', paddingBottom: '1.25rem', borderBottom: '1px solid hsl(var(--border))' }}>
                  <div style={{ padding: '0.9rem', background: 'hsl(var(--secondary))', borderLeft: '2px solid var(--gold-mid)' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <p style={{ margin: 0, color: 'var(--gold-mid)', fontFamily: "'Playfair Display', serif", fontWeight: 700, fontSize: '1.625rem' }}>{rev.toLocaleString()} ֏</p>
                      {prevRev > 0 || rev > 0 ? (
                        <span style={{ fontSize: '0.6875rem', fontWeight: 600, color: change >= 0 ? 'hsl(142, 50%, 45%)' : 'hsl(0, 60%, 52%)' }}>
                          {change >= 0 ? `+${change}%` : `${change}%`} {language === 'ru' ? 'к вчера' : 'vs yesterday'}
                        </span>
                      ) : null}
                    </div>
                    <p style={{ ...labelStyle, margin: '0.2rem 0 0', fontSize: '0.5rem' }}>{language === 'ru' ? 'Выручка за сегодня' : 'Today’s revenue'}</p>
                  </div>
                  <div style={{ padding: '0.9rem', background: 'hsl(var(--secondary))', borderLeft: '2px solid hsl(207, 55%, 48%)' }}>
                    <p style={{ margin: 0, color: 'hsl(207, 55%, 48%)', fontFamily: "'Playfair Display', serif", fontWeight: 700, fontSize: '1.625rem' }}>{sum?.completedCount ?? 0}</p>
                    <p style={{ ...labelStyle, margin: '0.2rem 0 0', fontSize: '0.5rem' }}>{language === 'ru' ? 'Завершено визитов' : 'Completed visits'}</p>
                  </div>
                </div>

                {(() => {
                  const customTrend = customTrendData?.dailyTrend ?? [];
                  const customMaxRev = Math.max(...customTrend.map(t => t.revenueAmd), 1000);
                  const exportFinancialCsv = () => {
                    downloadCsv(`hairstyle-laboratory-revenue-${trendStartDate}-to-${trendEndDate}.csv`, [
                      { report_type: 'summary', start_date: trendStartDate, end_date: trendEndDate, total_revenue_amd: customTrendData?.totalRevenueAmd ?? 0, total_completed_visits: customTrendData?.totalCompletedVisits ?? 0 },
                      ...customTrend.map(row => ({
                        report_type: 'daily_breakdown',
                        date: row.date,
                        revenue_amd: row.revenueAmd,
                        completed_visits: row.completedCount,
                      })),
                    ]);
                    toast.success(language === 'ru' ? 'CSV-файл финансовой статистики скачан' : 'Financial statistics CSV downloaded');
                  };
                  return (
                    <div style={{ marginBottom: '1.25rem', paddingBottom: '1.25rem', borderBottom: '1px solid hsl(var(--border))' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <p style={{ ...labelStyle, margin: 0, color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Финансовая динамика за период (֏)' : 'Financial trend for period (֏)'}</p>
                          <p style={{ margin: '0.15rem 0 0', fontSize: '0.75rem', color: 'hsl(var(--foreground))' }}>
                            <strong>{customTrendData?.totalRevenueAmd?.toLocaleString() ?? 0} ֏</strong> ({customTrendData?.totalCompletedVisits ?? 0} {language === 'ru' ? 'визитов' : 'visits'})
                          </p>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <input type="date" value={trendStartDate} onChange={e => setTrendStartDate(e.target.value)} style={{ padding: '0.25rem 0.4rem', background: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))', fontSize: '0.75rem' }} />
                          <span style={{ fontSize: '0.75rem', color: 'hsl(var(--muted-foreground))' }}>—</span>
                          <input type="date" value={trendEndDate} onChange={e => setTrendEndDate(e.target.value)} style={{ padding: '0.25rem 0.4rem', background: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))', fontSize: '0.75rem' }} />
                          <button type="button" className="btn-outline" onClick={exportFinancialCsv} style={{ padding: '0.3rem 0.6rem', fontSize: '0.5625rem' }}>
                            {language === 'ru' ? 'Экспорт CSV' : 'Export CSV'}
                          </button>
                        </div>
                      </div>
                      {customTrendLoading ? (
                        <p style={{ ...labelStyle, margin: '1rem 0', textAlign: 'center' }}>{language === 'ru' ? 'Загрузка...' : 'Loading...'}</p>
                      ) : customTrend.length === 0 ? (
                        <p style={{ margin: '1rem 0', fontSize: '0.8125rem', color: 'hsl(var(--muted-foreground))', textAlign: 'center' }}>{language === 'ru' ? 'За выбранный период данных нет.' : 'No data for selected period.'}</p>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.3rem', height: '6rem', paddingTop: '0.5rem', overflowX: 'auto' }}>
                          {customTrend.map(item => {
                            const heightPct = Math.max(8, Math.round((item.revenueAmd / customMaxRev) * 100));
                            const isToday = item.date === (todaySummary as { date?: string })?.date;
                            return (
                              <div key={item.date} title={`${item.date}: ${item.revenueAmd.toLocaleString()} ֏ (${item.completedCount} ${language === 'ru' ? 'визитов' : 'visits'})`} style={{ flex: 1, minWidth: '1.2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                                <div style={{ width: '100%', height: `${heightPct}%`, backgroundColor: isToday ? 'var(--gold-mid)' : 'hsl(207, 55%, 48%)', opacity: isToday ? 1 : 0.75, borderRadius: '2px 2px 0 0', transition: 'height 0.3s ease' }} />
                                <span style={{ fontSize: '0.45rem', color: 'hsl(var(--muted-foreground))', marginTop: '0.25rem', whiteSpace: 'nowrap' }}>{item.date.slice(5)}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            );
          })()}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(15rem, 1fr))', gap: '1.25rem' }}>
            <div>
              <p style={{ ...labelStyle, margin: '0 0 0.55rem', fontSize: '0.5625rem' }}>{language === 'ru' ? 'Ближайшие клиенты' : 'Today’s clients'}</p>
              {(todaySummary?.bookings ?? []).length === 0 ? <p style={{ margin: 0, fontSize: '0.8125rem', color: 'hsl(var(--muted-foreground))' }}>{language === 'ru' ? 'Сегодня записей нет.' : 'No appointments today.'}</p> : <div style={{ display: 'grid', gap: '0.45rem' }}>{(todaySummary?.bookings ?? []).slice(0, 4).map(booking => <div key={booking.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', fontSize: '0.8125rem' }}><span><strong>{booking.bookingTime}</strong> · {booking.clientName}</span><span style={{ color: statusColors[booking.status] }}>{booking.status === 'pending' ? (language === 'ru' ? 'ожидание' : 'pending') : (language === 'ru' ? 'подтв.' : 'confirmed')}</span></div>)}</div>}
            </div>
            <div>
              <p style={{ ...labelStyle, margin: '0 0 0.55rem', fontSize: '0.5625rem' }}>{language === 'ru' ? 'Свободные окна' : 'Free windows'}</p>
              {(todaySummary?.freeWindows ?? []).length === 0 ? <p style={{ margin: 0, fontSize: '0.8125rem', color: 'hsl(var(--muted-foreground))' }}>{language === 'ru' ? 'Нет открытых окон или день полностью занят.' : 'No open windows or the day is full.'}</p> : <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>{(todaySummary?.freeWindows ?? []).map(window => <span key={`${window.startTime}-${window.endTime}`} style={{ padding: '0.35rem 0.5rem', border: '1px solid hsl(var(--border))', fontSize: '0.75rem' }}>{window.startTime}–{window.endTime}</span>)}</div>}
            </div>
          </div>
        </section>

        <section style={{ ...cardStyle, marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <div><p style={{ ...labelStyle, margin: '0 0 0.35rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Недельная динамика' : 'Weekly activity'}</p><h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Последние 7 дней' : 'Last 7 days'}</h3></div>
            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}><p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{language === 'ru' ? 'Живые данные по записям' : 'Live booking data'}</p>{(weeklyBookingStats?.emailDeliveryErrors ?? 0) > 0 && <><button type="button" className="btn-outline" onClick={() => batchResendEmailFailuresMutation.mutate()} disabled={batchResendEmailFailuresMutation.isPending} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.6rem', fontSize: '0.5rem', borderColor: 'hsl(0 60% 50%)', color: 'hsl(0 60% 42%)' }}>{batchResendEmailFailuresMutation.isPending && <Loader2 size={11} className="animate-spin" />}{batchResendEmailFailuresMutation.isPending ? (language === 'ru' ? 'Отправка...' : 'Sending...') : (language === 'ru' ? 'Повторить ошибки email' : 'Resend email errors')}</button><button type="button" className="btn-outline" onClick={exportEmailErrorsCsv} style={{ padding: '0.45rem 0.6rem', fontSize: '0.5rem' }}>{language === 'ru' ? 'Экспорт ошибок CSV' : 'Export errors CSV'}</button></>}</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(8.5rem, 1fr))', gap: '0.75rem' }}>
            {[
              { label: language === 'ru' ? 'Новые' : 'New', value: weeklyBookingStats?.newBookings ?? 0, color: 'var(--gold-mid)' },
              { label: language === 'ru' ? 'Отменены' : 'Cancelled', value: weeklyBookingStats?.cancelledBookings ?? 0, color: statusColors.cancelled },
              { label: language === 'ru' ? 'Ожидают' : 'Pending', value: weeklyBookingStats?.pendingBookings ?? 0, color: statusColors.pending },
              { label: language === 'ru' ? 'Подтверждены' : 'Confirmed', value: weeklyBookingStats?.confirmedBookings ?? 0, color: statusColors.confirmed },
              { label: language === 'ru' ? 'Завершены' : 'Completed', value: weeklyBookingStats?.completedBookings ?? 0, color: 'hsl(207 55% 48%)' },
              { label: language === 'ru' ? 'Ошибки email' : 'Email errors', value: weeklyBookingStats?.emailDeliveryErrors ?? 0, color: 'hsl(0 60% 50%)' },
            ].map(stat => <div key={stat.label} style={{ padding: '0.9rem', background: 'hsl(var(--secondary))', borderTop: `2px solid ${stat.color}` }}><p style={{ margin: 0, color: stat.color, fontFamily: "'Playfair Display', serif", fontWeight: 700, fontSize: '1.75rem' }}>{stat.value}</p><p style={{ ...labelStyle, margin: '0.2rem 0 0', fontSize: '0.5rem' }}>{stat.label}</p></div>)}
          </div>
          {(emailDeliveryErrors ?? []).length > 0 && <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid hsl(var(--border))' }}><p style={{ ...labelStyle, margin: '0 0 0.65rem', color: 'hsl(0 60% 42%)' }}>{language === 'ru' ? 'Причины последних ошибок доставки' : 'Latest delivery error reasons'}</p><div style={{ display: 'grid', gap: '0.5rem' }}>{(emailDeliveryErrors ?? []).slice(0, 3).map(error => { const details = getDeliveryErrorDetails(error.errorMessage, language as 'ru' | 'en'); return <div key={error.bookingId} title={error.errorMessage ?? undefined} style={{ padding: '0.65rem 0.75rem', background: 'hsl(var(--secondary))', borderLeft: '2px solid hsl(0 60% 50%)', fontSize: '0.75rem', lineHeight: 1.45 }}><strong>{error.clientName}</strong> · {error.clientEmail}<span style={{ display: 'block', marginTop: '0.15rem', color: 'hsl(0 60% 42%)' }}><strong>{details.title}.</strong> {details.description}</span></div>; })}</div></div>}
        </section>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(9rem, 1fr))', gap: '0.75rem', marginBottom: '2rem' }}>
          {tabs.map(tab => (
            <button key={tab.id} onClick={() => selectTab(tab.id)} aria-pressed={activeTab === tab.id} style={{ textAlign: 'left', background: activeTab === tab.id ? 'hsl(var(--secondary))' : 'hsl(var(--card))', border: activeTab === tab.id ? '1px solid var(--gold-mid)' : '1px solid hsl(var(--border))', cursor: 'pointer', padding: '1rem', color: 'hsl(var(--foreground))', transition: 'background-color 180ms ease, border-color 180ms ease' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                <span style={{ fontFamily: "'Playfair Display', serif", fontWeight: 700, fontSize: '1rem' }}>{tab.label}</span>
                {typeof tab.count === 'number' && <span style={{ ...labelStyle, color: activeTab === tab.id ? 'var(--gold-mid)' : 'hsl(var(--muted-foreground))', fontSize: '0.625rem' }}>{tab.count}</span>}
              </div>
              <span style={{ display: 'block', ...labelStyle, marginTop: '0.35rem', fontSize: '0.5625rem', lineHeight: 1.35 }}>{tab.description}</span>
            </button>
          ))}
        </div>

        {activeTab === 'bookings' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Рабочая очередь' : 'Work queue'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Заявки клиентов' : 'Client bookings'}</h3>
            </div>
            <section style={{ ...cardStyle, marginBottom: '1.5rem', borderColor: 'var(--gold-mid)' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Запись от администратора' : 'Admin booking'}</p>
              <h4 style={{ margin: 0, fontFamily: "'Playfair Display', serif", fontStyle: 'italic', fontSize: '1.3rem' }}>{language === 'ru' ? 'Добавить визит для клиента' : 'Add a visit for a client'}</h4>
              <p style={{ margin: '0.55rem 0 1.1rem', color: 'hsl(var(--muted-foreground))', fontSize: '0.8rem', lineHeight: 1.5 }}>{language === 'ru' ? 'Выбери существующего клиента, услугу, дату и время. Запись сразу получит статус «подтверждено».' : 'Choose an existing client, service, date, and time. The booking will be confirmed immediately.'}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(14rem, 1fr))', gap: '1rem' }}>
                <label style={{ display: 'grid', gap: '0.4rem' }}>
                  <span style={labelStyle}>{language === 'ru' ? 'Клиент' : 'Client'}</span>
                  <input value={adminBookingSearch} onChange={event => setAdminBookingSearch(event.target.value)} placeholder={language === 'ru' ? 'Поиск по имени или телефону' : 'Search by name or phone'} style={{ ...inputStyle, border: '1px solid hsl(var(--border))', padding: '0.65rem 0.75rem' }} />
                  <select value={adminBookingForm.clientId} onChange={event => setAdminBookingForm(current => ({ ...current, clientId: event.target.value }))} style={{ ...inputStyle, background: 'hsl(var(--card))' }}>
                    <option value="">{language === 'ru' ? 'Выбери клиента' : 'Choose a client'}</option>
                    {adminBookingClients.map(client => <option key={client.id} value={client.id}>{client.name} · {client.phone}</option>)}
                  </select>
                  {selectedAdminBookingClient && <small style={{ color: 'hsl(var(--muted-foreground))', fontSize: '0.7rem' }}>{selectedAdminBookingClient.email || (language === 'ru' ? 'Email не указан' : 'No email')}</small>}
                </label>
                <div style={{ display: 'grid', gap: '0.4rem' }}>
                  <span style={labelStyle}>{language === 'ru' ? 'Услуги' : 'Services'}</span>
                  <div style={{ display: 'grid', gap: '0.45rem' }}>
                    {(managedServices ?? []).filter(service => service.isActive === 'yes').map(service => <label key={service.id} style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.55rem 0.65rem', border: '1px solid hsl(var(--border))', cursor: 'pointer', fontSize: '0.8rem' }}><input type="checkbox" checked={adminBookingForm.serviceIds.includes(service.id)} onChange={event => setAdminBookingForm(current => ({ ...current, serviceIds: event.target.checked ? [...current.serviceIds, service.id] : current.serviceIds.filter(id => id !== service.id) }))} /><span>{language === 'ru' ? service.nameRu : service.nameEn}</span><small style={{ marginLeft: 'auto', color: 'hsl(var(--muted-foreground))' }}>{service.priceAmd !== null ? `${service.priceAmd.toLocaleString()} ֏` : service.priceMinAmd !== null && service.priceMaxAmd !== null ? `${service.priceMinAmd.toLocaleString()}–${service.priceMaxAmd.toLocaleString()} ֏` : '—'}</small></label>)}
                  </div>
                </div>
                <label style={{ display: 'grid', gap: '0.4rem' }}><span style={labelStyle}>{language === 'ru' ? 'Дата' : 'Date'}</span><input type="date" value={adminBookingForm.bookingDate} onChange={event => setAdminBookingForm(current => ({ ...current, bookingDate: event.target.value }))} style={{ ...inputStyle, border: '1px solid hsl(var(--border))', padding: '0.65rem 0.75rem' }} /></label>
                <label style={{ display: 'grid', gap: '0.4rem' }}><span style={labelStyle}>{language === 'ru' ? 'Время' : 'Time'}</span><input type="time" value={adminBookingForm.bookingTime} onChange={event => setAdminBookingForm(current => ({ ...current, bookingTime: event.target.value }))} style={{ ...inputStyle, border: '1px solid hsl(var(--border))', padding: '0.65rem 0.75rem' }} /></label>
              </div>
              <label style={{ display: 'grid', gap: '0.4rem', marginTop: '1rem' }}><span style={labelStyle}>{language === 'ru' ? 'Комментарий' : 'Note'}</span><textarea value={adminBookingForm.comment} onChange={event => setAdminBookingForm(current => ({ ...current, comment: event.target.value }))} rows={2} placeholder={language === 'ru' ? 'Например: запись по телефону' : 'For example: booked by phone'} style={{ ...inputStyle, border: '1px solid hsl(var(--border))', padding: '0.65rem 0.75rem', resize: 'vertical' }} /></label>
              <button type="button" className="btn-primary" disabled={!adminBookingForm.clientId || adminBookingForm.serviceIds.length === 0 || !adminBookingForm.bookingDate || !adminBookingForm.bookingTime || createAdminBookingMutation.isPending} onClick={() => createAdminBookingMutation.mutate({ clientId: Number(adminBookingForm.clientId), serviceIds: adminBookingForm.serviceIds, bookingDate: adminBookingForm.bookingDate, bookingTime: adminBookingForm.bookingTime, comment: adminBookingForm.comment.trim() || undefined })} style={{ marginTop: '1rem' }}>{createAdminBookingMutation.isPending ? (language === 'ru' ? 'Создаю...' : 'Creating...') : (language === 'ru' ? 'Добавить подтверждённую запись' : 'Add confirmed booking')}</button>
            </section>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
              <span style={{ ...labelStyle, fontSize: '0.5625rem', marginRight: '0.35rem' }}>{language === 'ru' ? 'Раздел заявок' : 'Booking section'}</span>
              {([
                { id: 'active', label: language === 'ru' ? 'Текущие записи' : 'Current bookings' },
                { id: 'archive', label: language === 'ru' ? 'Архив' : 'Archive' },
                { id: 'all', label: language === 'ru' ? 'Все записи' : 'All bookings' },
              ] as { id: BookingView; label: string }[]).map(view => (
                <button type="button" key={view.id} onClick={() => { setBookingView(view.id); setBookingStatusFilter('all'); }} aria-pressed={bookingView === view.id} style={{ ...labelStyle, fontSize: '0.5625rem', padding: '0.55rem 0.75rem', color: bookingView === view.id ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))', background: bookingView === view.id ? 'hsl(var(--secondary))' : 'transparent', border: `1px solid ${bookingView === view.id ? 'var(--gold-mid)' : 'hsl(var(--border))'}`, cursor: 'pointer' }}>
                  {view.label}
                </button>
              ))}
              <span style={{ ...labelStyle, fontSize: '0.5625rem', marginLeft: '0.25rem' }}>{language === 'ru' ? 'Завершённые визиты автоматически переходят в архив.' : 'Completed visits move to the archive automatically.'}</span>
            </div>
            {bookingPageLoading ? <p style={labelStyle}>{language === 'ru' ? 'Загрузка...' : 'Loading...'}</p>
            : bookingPageError ? <p style={{ ...labelStyle, color: 'hsl(0, 60%, 50%)' }}>{language === 'ru' ? 'Не удалось загрузить заявки. Обновите страницу.' : 'Bookings could not be loaded. Refresh the page.'}</p>
            : (bookingPageData?.total ?? 0) === 0 ? <p style={labelStyle}>{language === 'ru' ? 'Нет заявок' : 'No bookings yet'}</p>
            : (
              <>
                <p style={{ margin: '0 0 1.5rem', padding: '0.875rem 1rem', borderLeft: '2px solid var(--gold-mid)', backgroundColor: 'hsl(var(--secondary))', color: 'hsl(var(--muted-foreground))', fontSize: '0.8125rem', lineHeight: 1.5 }}>
                  {language === 'ru'
                    ? 'Сначала обработайте новые заявки. После визита откройте подтверждённую запись и отправьте клиенту личную просьбу оставить отзыв.'
                    : 'Handle new requests first. After a completed visit, open the confirmed booking and send the client a personal review request.'}
                </p>
                <div style={{ display: 'grid', gap: '1rem', marginBottom: '1.5rem', paddingBottom: '1rem', borderBottom: '1px solid hsl(var(--border))' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', gap: '1rem', flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem', minWidth: 'min(100%, 16rem)', flex: '1 1 15rem' }}>
                    <span style={{ ...labelStyle, fontSize: '0.5625rem' }}>{language === 'ru' ? 'Поиск клиента или заявки' : 'Search clients or bookings'}</span>
                    <input value={bookingSearch} onChange={event => setBookingSearch(event.target.value)} placeholder={language === 'ru' ? 'Имя, телефон или email' : 'Name, phone, or email'} style={{ ...inputStyle, border: '1px solid hsl(var(--border))', padding: '0.625rem 0.75rem' }} />
                  </label>
                  <div>
                    <p style={{ ...labelStyle, margin: '0 0 0.625rem', fontSize: '0.5625rem' }}>{language === 'ru' ? 'Статус' : 'Status'}</p>
                    <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap' }}>
                      {([
                        { id: 'all', label: language === 'ru' ? 'Все' : 'All' },
                        ...(bookingView !== 'archive' ? [
                          { id: 'pending', label: language === 'ru' ? 'Новые' : 'New' },
                          { id: 'confirmed', label: language === 'ru' ? 'Запланированы' : 'Scheduled' },
                        ] : []),
                        ...(bookingView !== 'active' ? [
                          { id: 'completed', label: language === 'ru' ? 'Завершены' : 'Completed' },
                          { id: 'declined', label: language === 'ru' ? 'Отклонены' : 'Declined' },
                          { id: 'cancelled', label: language === 'ru' ? 'Отменены' : 'Cancelled' },
                        ] : []),
                      ] as { id: BookingStatusFilter; label: string }[]).map(filter => (
                        <button
                          key={filter.id}
                          onClick={() => setBookingStatusFilter(filter.id)}
                          aria-pressed={bookingStatusFilter === filter.id}
                          style={{
                            ...labelStyle,
                            fontSize: '0.5625rem',
                            padding: '0.5rem 0.625rem',
                            color: bookingStatusFilter === filter.id ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))',
                            background: bookingStatusFilter === filter.id ? 'hsl(var(--secondary))' : 'transparent',
                            border: '1px solid hsl(var(--border))',
                            cursor: 'pointer',
                          }}
                        >
                          {filter.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem', minWidth: '11rem' }}>
                    <span style={{ ...labelStyle, fontSize: '0.5625rem' }}>{language === 'ru' ? 'Сортировка' : 'Sort'}</span>
                    <select
                      value={bookingSort}
                      onChange={event => setBookingSort(event.target.value as BookingSort)}
                      style={{ color: 'hsl(var(--foreground))', backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 0, padding: '0.625rem 0.75rem', fontFamily: "'Inter', sans-serif", fontSize: '0.75rem' }}
                    >
                      <option value="appointmentAsc">{language === 'ru' ? 'Ближайшие сначала' : 'Nearest first'}</option>
                      <option value="appointmentDesc">{language === 'ru' ? 'Поздние сначала' : 'Latest first'}</option>
                      <option value="newest">{language === 'ru' ? 'Новые заявки' : 'Newest requests'}</option>
                      <option value="statusAsc">{language === 'ru' ? 'По статусу' : 'By status'}</option>
                    </select>
                  </label>
                  <button type="button" className="btn-outline" onClick={exportBookingsCsv} disabled={visibleBookings.length === 0} style={{ fontSize: '0.5625rem', padding: '0.625rem 0.9rem' }}>
                    {language === 'ru' ? 'Скачать CSV' : 'Download CSV'}
                  </button>
                </div>
                </div>
                {visibleBookings.length === 0 ? (
                  <p style={labelStyle}>{language === 'ru' ? 'Заявок с таким статусом нет' : 'No bookings match this status'}</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {visibleBookings.map(booking => (
                  <div key={booking.id} style={{ ...cardStyle }}>
                    <div style={{ position: 'absolute', top: 0, left: 0, width: '3px', height: '100%', backgroundColor: statusColors[booking.status] }} />
                    <div style={{ paddingLeft: '0.75rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <p style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.125rem', fontWeight: 700, color: 'hsl(var(--foreground))', margin: '0 0 0.25rem' }}>{booking.clientName}</p>
                          <p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{booking.referenceNumber}</p>
                        </div>
                        <span style={{ ...labelStyle, fontSize: '0.5625rem', color: statusColors[booking.completedAt ? 'completed' : booking.status], border: `1px solid ${statusColors[booking.completedAt ? 'completed' : booking.status]}`, padding: '0.25rem 0.625rem' }}>
                          {bookingStatusLabel(booking.completedAt ? 'completed' : booking.status, language)}
                        </span>
                        {booking.hasEmailDeliveryFailure && <span title={language === 'ru' ? 'Есть ошибка отправки email — откройте историю уведомлений' : 'An email delivery failed — open notification history'} style={{ ...labelStyle, fontSize: '0.5rem', color: 'hsl(0 60% 50%)', border: '1px solid hsl(0 60% 50%)', padding: '0.25rem 0.5rem', background: 'hsl(0 60% 96%)' }}>{language === 'ru' ? 'Ошибка email' : 'Email error'}</span>}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(8rem, 1fr))', gap: '0.75rem 1.25rem', marginBottom: '1rem' }}>
                        {[
                          { label: language === 'ru' ? 'Услуги' : 'Services', value: booking.serviceSummary || booking.serviceName },
                          { label: language === 'ru' ? 'Дата' : 'Date', value: booking.bookingDate },
                          { label: language === 'ru' ? 'Время' : 'Time', value: booking.bookingTime },
                          { label: language === 'ru' ? 'Длительность' : 'Duration', value: booking.totalDurationMinutes ? `${booking.totalDurationMinutes} ${language === 'ru' ? 'мин' : 'min'}` : '—' },
                          { label: language === 'ru' ? 'Стоимость' : 'Price', value: booking.totalPriceSummary || '—' },
                          ...(booking.status === 'completed' ? [{ label: language === 'ru' ? 'Финальная оплата' : 'Final price', value: `${(booking.finalPriceAmd ?? 0).toLocaleString()} ֏` }] : []),
                          { label: language === 'ru' ? 'Телефон' : 'Phone', value: booking.clientPhone },
                          ...(booking.clientEmail ? [{ label: 'Email', value: booking.clientEmail }] : []),
                          ...(booking.clientInstagram ? [{ label: 'Instagram', value: `@${booking.clientInstagram.replace(/^@/, '')}` }] : []),
                        ].map(row => (
                          <div key={row.label}>
                            <p style={{ ...labelStyle, margin: '0 0 0.25rem', fontSize: '0.5625rem' }}>{row.label}</p>
                            <p style={{ fontFamily: "'Inter', sans-serif", fontSize: '0.875rem', color: 'hsl(var(--foreground))', margin: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{row.value}</p>
                          </div>
                        ))}
                      </div>
                      {booking.comment && <p style={{ fontSize: '0.8125rem', color: 'hsl(var(--muted-foreground))', marginBottom: '1rem', fontStyle: 'italic' }}>"{booking.comment}"</p>}
                      {booking.manualDepositAmountAmd && (
                        <div style={{ marginBottom: '1rem', padding: '0.85rem', border: '1px solid hsl(var(--border))', background: 'hsl(var(--secondary))' }}>
                          <p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Предоплата' : 'Manual deposit'}</p>
                          <p style={{ margin: '0.35rem 0 0', fontSize: '0.8125rem' }}>{booking.manualDepositAmountAmd.toLocaleString()} ֏ · {booking.manualDepositStatus === 'verified' ? (language === 'ru' ? 'подтверждена' : 'verified') : booking.manualDepositStatus === 'proof_received' ? (language === 'ru' ? 'чек получен' : 'receipt received') : (language === 'ru' ? 'ожидает проверки' : 'awaiting review')}</p>
                          {booking.manualDepositReceiptKey && <DepositReceiptPreview bookingId={booking.id} language={language} />}
                          {booking.manualDepositStatus === 'proof_received' && <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.8rem' }}><button type="button" className="btn-primary" style={{ fontSize: '0.5625rem', padding: '0.55rem 0.75rem' }} disabled={manualDepositStatusMutation.isPending || invalidReceiptMutation.isPending} onClick={() => manualDepositStatusMutation.mutate({ id: booking.id, status: 'verified' })}>{language === 'ru' ? 'Подтвердить оплату' : 'Verify payment'}</button><button type="button" className="btn-outline" style={{ fontSize: '0.5625rem', padding: '0.55rem 0.75rem' }} disabled={manualDepositStatusMutation.isPending || invalidReceiptMutation.isPending} onClick={() => invalidReceiptMutation.mutate({ id: booking.id })}>{language === 'ru' ? 'Чек недействителен — отклонить' : 'Invalid receipt — decline'}</button></div>}
                        </div>
                      )}
                      {(booking.status === 'pending' || booking.status === 'confirmed') && (
                        <div style={{ marginBottom: '1rem', padding: '0.85rem', border: '1px solid hsl(var(--border))', background: 'hsl(var(--secondary))' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                            <div>
                              <p style={{ ...labelStyle, margin: '0 0 0.3rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Услуги визита' : 'Visit services'}</p>
                              <p style={{ margin: 0, fontSize: '0.8125rem', color: 'hsl(var(--foreground))' }}>{booking.serviceSummary || booking.serviceName}</p>
                            </div>
                            <button type="button" className="btn-outline" style={{ fontSize: '0.5625rem', padding: '0.5rem 0.7rem' }} onClick={() => {
                              setEditingServicesBookingId(booking.id);
                              setEditingServiceIds(booking.selectedServices?.length ? booking.selectedServices.map(service => service.serviceId) : [booking.serviceId]);
                            }}>
                              {language === 'ru' ? 'Изменить услуги' : 'Change services'}
                            </button>
                          </div>
                          {editingServicesBookingId === booking.id && (
                            <div style={{ marginTop: '0.85rem', paddingTop: '0.85rem', borderTop: '1px solid hsl(var(--border))' }}>
                              <p style={{ margin: '0 0 0.7rem', fontSize: '0.75rem', color: 'hsl(var(--muted-foreground))' }}>{language === 'ru' ? 'Отметь все услуги, которые клиент фактически выбрал. Время и стоимость пересчитаются автоматически.' : 'Select every service the client will receive. Duration and price will update automatically.'}</p>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))', gap: '0.5rem' }}>
                                {(managedServices ?? []).filter(service => service.isActive === 'yes' || editingServiceIds.includes(service.id)).map(service => (
                                  <label key={service.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', padding: '0.65rem', border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', cursor: 'pointer' }}>
                                    <input type="checkbox" checked={editingServiceIds.includes(service.id)} onChange={event => setEditingServiceIds(current => event.target.checked ? [...current, service.id] : current.filter(id => id !== service.id))} style={{ marginTop: '0.15rem' }} />
                                    <span style={{ minWidth: 0 }}><strong style={{ display: 'block', fontSize: '0.8rem', overflowWrap: 'anywhere' }}>{language === 'ru' ? service.nameRu : service.nameEn}</strong><small style={{ display: 'block', marginTop: '0.2rem', color: 'hsl(var(--muted-foreground))', fontSize: '0.65rem' }}>{service.durationMinutes} {language === 'ru' ? 'мин' : 'min'} · {service.priceAmd !== null ? `${service.priceAmd.toLocaleString()} ֏` : service.priceMinAmd !== null && service.priceMaxAmd !== null ? `${service.priceMinAmd.toLocaleString()}–${service.priceMaxAmd.toLocaleString()} ֏` : (language === 'ru' ? 'цена по запросу' : 'price on request')}</small></span>
                                  </label>
                                ))}
                              </div>
                              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.8rem' }}>
                                <button type="button" className="btn-primary" style={{ fontSize: '0.5625rem', padding: '0.55rem 0.75rem' }} disabled={editingServiceIds.length === 0 || updateBookingServicesMutation.isPending} onClick={() => updateBookingServicesMutation.mutate({ id: booking.id, serviceIds: editingServiceIds })}>{updateBookingServicesMutation.isPending ? (language === 'ru' ? 'Сохраняю...' : 'Saving...') : (language === 'ru' ? 'Сохранить услуги' : 'Save services')}</button>
                                <button type="button" className="btn-ghost" style={{ fontSize: '0.5625rem', padding: '0.55rem 0.75rem' }} onClick={() => { setEditingServicesBookingId(null); setEditingServiceIds([]); }}>{language === 'ru' ? 'Отмена' : 'Cancel'}</button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {booking.status === 'cancelled' && booking.cancellationReason && <p style={{ margin: '0 0 1rem', padding: '0.75rem', borderLeft: '2px solid hsl(var(--muted-foreground))', background: 'hsl(var(--secondary))', color: 'hsl(var(--muted-foreground))', fontSize: '0.8125rem', lineHeight: 1.5 }}><strong style={{ color: 'hsl(var(--foreground))' }}>{language === 'ru' ? 'Причина отмены: ' : 'Cancellation reason: '}</strong>{booking.cancellationReason}</p>}
                      <BookingEmailHistory bookingId={booking.id} clientEmail={booking.clientEmail} language={language as 'ru' | 'en'} />
                      {booking.clientId && (
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => { setSelectedClientId(booking.clientId); selectTab('clients'); }}
                          style={{ fontSize: '0.625rem', padding: '0 0 1rem', color: 'var(--gold-mid)' }}
                        >
                          {language === 'ru' ? 'Открыть память о клиенте →' : 'Open client memory →'}
                        </button>
                      )}
                      {(booking.status === 'pending' || booking.status === 'confirmed') && (
                        <a
                          href={buildGoogleCalendarBookingUrl(booking)}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-outline"
                          style={{ display: 'inline-flex', alignItems: 'center', margin: '0 0 1rem', fontSize: '0.625rem', padding: '0.625rem 1rem', textDecoration: 'none' }}
                        >
                          {language === 'ru' ? 'Добавить в Google Календарь' : 'Add to Google Calendar'}
                        </a>
                      )}
                      {booking.status === 'pending' && (
                        <div style={{ display: 'flex', gap: '0.75rem' }}>
                          <button className="btn-primary" title={booking.manualDepositAmountAmd && booking.manualDepositStatus !== 'verified' ? (language === 'ru' ? 'Сначала подтвердите чек предоплаты' : 'Verify the deposit receipt first') : undefined} style={{ flex: 1, fontSize: '0.625rem', padding: '0.625rem 1rem' }} onClick={() => confirmMutation.mutate({ id: booking.id })} disabled={confirmMutation.isPending || declineMutation.isPending || Boolean(booking.manualDepositAmountAmd && booking.manualDepositStatus !== 'verified')}>
                            {language === 'ru' ? 'Подтвердить' : 'Confirm'}
                          </button>
                          <button className="btn-outline" style={{ flex: 1, fontSize: '0.625rem', padding: '0.625rem 1rem' }} onClick={() => declineMutation.mutate({ id: booking.id })} disabled={confirmMutation.isPending || declineMutation.isPending}>
                            {language === 'ru' ? 'Отклонить' : 'Decline'}
                          </button>
                        </div>
                      )}
                      {(booking.status === 'completed' || (booking.status === 'confirmed' && booking.completedAt)) && (
                        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', paddingTop: '0.25rem', marginBottom: '0.75rem' }}>
                          {booking.clientEmail && (
                            <>
                              <button
                                className="btn-outline"
                                style={{ fontSize: '0.625rem', padding: '0.625rem 1rem' }}
                                onClick={() => requestReviewMutation.mutate({ id: booking.id })}
                                disabled={requestReviewMutation.isPending}
                              >
                                {requestReviewMutation.isPending
                                  ? <><Loader2 size={13} className="animate-spin" style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />{language === 'ru' ? 'Отправка...' : 'Sending...'}</>
                                  : (language === 'ru' ? 'Отправить запрос на отзыв' : 'Send review request')}
                              </button>
                              <span aria-live="polite" style={{ ...labelStyle, fontSize: '0.5625rem', color: lastReviewRequestBookingId === booking.id ? statusColors.completed : 'hsl(var(--muted-foreground))' }}>
                                {lastReviewRequestBookingId === booking.id
                                  ? (language === 'ru' ? 'Письмо отправлено' : 'Email sent')
                                  : (language === 'ru' ? 'Отправляй после визита' : 'Send after the visit')}
                              </span>
                            </>
                          )}
                          <button
                            type="button"
                            className="btn-outline"
                            style={{ fontSize: '0.625rem', padding: '0.625rem 1rem' }}
                            onClick={() => {
                              setEditingFinalPriceBookingId(booking.id);
                              setEditFinalPriceVal(String(booking.finalPriceAmd ?? 15000));
                            }}
                          >
                            {language === 'ru' ? 'Изменить сумму оплаты' : 'Edit final payment'}
                          </button>
                        </div>
                      )}
                      {editingFinalPriceBookingId === booking.id && (
                        <div style={{ marginTop: '0.75rem', marginBottom: '1rem', padding: '1rem', border: '1px solid var(--gold-mid)', background: 'hsl(var(--secondary))' }}>
                          <p style={{ ...labelStyle, margin: '0 0 0.5rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Корректировка финальной оплаты (֏)' : 'Edit final payment (֏)'}</p>
                          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                              type="number"
                              min="0"
                              step="500"
                              value={editFinalPriceVal}
                              onChange={e => setEditFinalPriceVal(e.target.value)}
                              style={{ ...inputStyle, width: '12rem', background: 'hsl(var(--card))' }}
                              placeholder="15000"
                            />
                            <button
                              type="button"
                              className="btn-primary"
                              style={{ fontSize: '0.625rem', padding: '0.6rem 1rem' }}
                              disabled={!editFinalPriceVal || updateFinalPriceMutation.isPending}
                              onClick={() => {
                                const parsed = parseInt(editFinalPriceVal, 10);
                                if (!isNaN(parsed) && parsed >= 0) {
                                  updateFinalPriceMutation.mutate({ id: booking.id, finalPriceAmd: parsed });
                                }
                              }}
                            >
                              {updateFinalPriceMutation.isPending ? (language === 'ru' ? 'Сохранение...' : 'Saving...') : (language === 'ru' ? 'Сохранить сумму' : 'Save amount')}
                            </button>
                            <button
                              type="button"
                              className="btn-outline"
                              style={{ fontSize: '0.625rem', padding: '0.6rem 1rem' }}
                              onClick={() => setEditingFinalPriceBookingId(null)}
                            >
                              {language === 'ru' ? 'Отмена' : 'Cancel'}
                            </button>
                          </div>
                        </div>
                      )}
                      {(booking.status === 'pending' || booking.status === 'confirmed') && !booking.completedAt && (
                        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.9rem' }}>
                          <button type="button" className="btn-outline" style={{ fontSize: '0.625rem', padding: '0.625rem 1rem' }} onClick={() => { setRescheduleBookingId(booking.id); setRescheduleDate(booking.bookingDate); setRescheduleTime(booking.bookingTime); setRescheduleNote(''); }}>
                            {language === 'ru' ? 'Перенести' : 'Reschedule'}
                          </button>
                          {booking.status === 'confirmed' && <button type="button" className="btn-primary" style={{ fontSize: '0.625rem', padding: '0.625rem 1rem' }} onClick={() => { setCompleteBookingId(booking.id); setFinalPriceAmd(String(booking.finalPriceAmd ?? 15000)); setCompletionNote(''); }}>
                            {language === 'ru' ? 'Визит завершён' : 'Complete visit'}
                          </button>}
                        </div>
                      )}
                      {rescheduleBookingId === booking.id && (
                        <div style={{ marginTop: '1rem', padding: '1rem', border: '1px solid var(--gold-mid)', background: 'hsl(var(--secondary))' }}>
                          <p style={{ ...labelStyle, margin: '0 0 0.75rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Перенос визита' : 'Reschedule visit'}</p>
                          <p style={{ margin: '0 0 0.85rem', fontSize: '0.8125rem', color: 'hsl(var(--muted-foreground))', lineHeight: 1.55 }}>
                            {language === 'ru' ? `Сейчас: ${booking.bookingDate} · ${booking.bookingTime}. Выбери новую дату — затем только свободное окно нужной длительности.` : `Currently: ${booking.bookingDate} · ${booking.bookingTime}. Choose a new date, then an available window that fits the visit.`}
                          </p>
                          <label style={{ display: 'grid', gap: '0.4rem' }}>
                            <span style={labelStyle}>{language === 'ru' ? 'Новая дата' : 'New date'}</span>
                            <select aria-label={language === 'ru' ? 'Новая дата визита' : 'New visit date'} value={rescheduleDate} onChange={event => { setRescheduleDate(event.target.value); setRescheduleTime(''); }} style={{ ...inputStyle, background: 'hsl(var(--card))' }}>
                              <option value="">{language === 'ru' ? 'Выбери доступную дату' : 'Choose an available date'}</option>
                              {(openDates ?? []).map(date => <option key={date} value={date}>{new Date(`${date}T12:00:00`).toLocaleDateString(language === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', weekday: 'short' })}</option>)}
                            </select>
                          </label>
                          <fieldset style={{ margin: '1rem 0 0', padding: 0, border: 'none' }}>
                            <legend style={{ ...labelStyle, marginBottom: '0.6rem' }}>{language === 'ru' ? 'Доступные окна' : 'Available time windows'}</legend>
                            {!rescheduleDate && <p style={{ margin: 0, fontSize: '0.8125rem', color: 'hsl(var(--muted-foreground))' }}>{language === 'ru' ? 'Сначала выбери дату.' : 'Choose a date first.'}</p>}
                            {rescheduleDate && rescheduleSlotsLoading && <p style={{ margin: 0, fontSize: '0.8125rem', color: 'hsl(var(--muted-foreground))' }}>{language === 'ru' ? 'Проверяю свободные окна...' : 'Checking available windows...'}</p>}
                            {rescheduleDate && !rescheduleSlotsLoading && (rescheduleSlots ?? []).length === 0 && <p style={{ margin: 0, fontSize: '0.8125rem', color: 'hsl(var(--muted-foreground))' }}>{language === 'ru' ? 'Для этой длительности свободных окон нет. Выбери другую дату.' : 'No free windows fit this visit. Choose another date.'}</p>}
                            {rescheduleDate && !rescheduleSlotsLoading && (rescheduleSlots ?? []).length > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                                {(rescheduleSlots ?? []).map(time => (
                                  <button key={time} type="button" aria-pressed={rescheduleTime === time} onClick={() => setRescheduleTime(time)} style={{ minWidth: '4.25rem', padding: '0.55rem 0.75rem', border: `1px solid ${rescheduleTime === time ? 'var(--gold-mid)' : 'hsl(var(--border))'}`, background: rescheduleTime === time ? 'var(--gold-mid)' : 'hsl(var(--card))', color: rescheduleTime === time ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))', fontFamily: "'Inter', sans-serif", fontSize: '0.75rem', cursor: 'pointer', transition: 'background-color 160ms var(--ease-out), border-color 160ms var(--ease-out)' }}>{time}</button>
                                ))}
                              </div>
                            )}
                          </fieldset>
                          <input value={rescheduleNote} onChange={event => setRescheduleNote(event.target.value)} placeholder={language === 'ru' ? 'Причина или заметка (необязательно)' : 'Reason or note (optional)'} style={{ ...inputStyle, marginTop: '0.75rem' }} />
                          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
                            <button type="button" className="btn-primary" style={{ flex: 1, fontSize: '0.625rem' }} disabled={!rescheduleDate || !hasSelectedRescheduleSlot || rescheduleMutation.isPending} onClick={() => rescheduleMutation.mutate({ id: booking.id, bookingDate: rescheduleDate, bookingTime: rescheduleTime, note: rescheduleNote.trim() || undefined })}>{language === 'ru' ? 'Сохранить перенос' : 'Save move'}</button>
                            <button type="button" className="btn-outline" style={{ flex: 1, fontSize: '0.625rem' }} onClick={() => setRescheduleBookingId(null)}>{language === 'ru' ? 'Отмена' : 'Cancel'}</button>
                          </div>
                        </div>
                      )}
                      {completeBookingId === booking.id && (
                        <div style={{ marginTop: '1rem', padding: '1rem', border: '1px solid hsl(142 50% 40% / 0.5)', background: 'hsl(142 50% 40% / 0.08)' }}>
                          <p style={{ ...labelStyle, margin: '0 0 0.75rem', color: 'hsl(142 50% 40%)' }}>{language === 'ru' ? 'Завершить визит и обновить память' : 'Complete visit and update memory'}</p>
                          <input type="number" min="0" value={finalPriceAmd} onChange={event => setFinalPriceAmd(event.target.value)} placeholder={language === 'ru' ? 'Фактическая стоимость в ֏ (необязательно)' : 'Final amount in ֏ (optional)'} style={inputStyle} />
                          <input value={completionNote} onChange={event => setCompletionNote(event.target.value)} placeholder={language === 'ru' ? 'Заметка к визиту (необязательно)' : 'Visit note (optional)'} style={{ ...inputStyle, marginTop: '0.75rem' }} />
                          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
                            <button type="button" className="btn-primary" style={{ flex: 1, fontSize: '0.625rem' }} disabled={completeMutation.isPending} onClick={() => completeMutation.mutate({ id: booking.id, finalPriceAmd: finalPriceAmd ? Number(finalPriceAmd) : undefined, note: completionNote.trim() || undefined })}>{language === 'ru' ? 'Подтвердить завершение' : 'Confirm completion'}</button>
                            <button type="button" className="btn-outline" style={{ flex: 1, fontSize: '0.625rem' }} onClick={() => setCompleteBookingId(null)}>{language === 'ru' ? 'Отмена' : 'Cancel'}</button>
                          </div>
                        </div>
                      )}
                      <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid hsl(var(--border))' }}>
                        {deleteBookingId === booking.id ? (
                          <div style={{ padding: '0.875rem', border: '1px solid hsl(0 60% 50% / 0.55)', background: 'hsl(0 60% 50% / 0.08)' }}>
                            <p style={{ margin: '0 0 0.75rem', fontSize: '0.8125rem', color: 'hsl(var(--foreground))', lineHeight: 1.5 }}>
                              {language === 'ru' ? 'Удалить эту запись навсегда? История визита, запросы на отзыв и связанные данные будут удалены.' : 'Delete this booking permanently? Its visit history, review requests, and related data will be removed.'}
                            </p>
                            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                              <button type="button" className="btn-outline" onClick={() => setDeleteBookingId(null)} disabled={deleteBookingMutation.isPending}>{language === 'ru' ? 'Отмена' : 'Cancel'}</button>
                              <button type="button" className="btn-outline" onClick={() => deleteBookingMutation.mutate({ id: booking.id })} disabled={deleteBookingMutation.isPending} style={{ color: 'hsl(0, 60%, 50%)', borderColor: 'hsl(0, 60%, 50%)' }}>
                                {deleteBookingMutation.isPending ? <><Loader2 size={13} className="animate-spin" style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />{language === 'ru' ? 'Удаление...' : 'Deleting...'}</> : (language === 'ru' ? 'Удалить навсегда' : 'Delete permanently')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button type="button" className="btn-ghost" onClick={() => setDeleteBookingId(booking.id)} style={{ color: 'hsl(0, 60%, 50%)', fontSize: '0.625rem', padding: 0 }}>
                            <Trash2 size={13} style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />{language === 'ru' ? 'Удалить запись' : 'Delete booking'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                    ))}
                  </div>
                )}
                {(bookingPageData?.total ?? 0) > 0 && (
                  <div style={{ marginTop: '1.25rem', display: 'grid', gap: '0.6rem', justifyItems: 'center' }}>
                    <p data-testid="booking-page-summary" aria-live="polite" style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>
                      {language === 'ru'
                        ? `Страница ${bookingPage} из ${bookingPageCount} · всего ${bookingPageData?.total ?? 0}`
                        : `Page ${bookingPage} of ${bookingPageCount} · ${bookingPageData?.total ?? 0} total`}
                    </p>
                    <Pagination aria-label={language === 'ru' ? 'Страницы заявок' : 'Booking pages'}>
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationLink href="#bookings" size="default" aria-label={language === 'ru' ? 'Предыдущая страница заявок' : 'Previous booking page'} aria-disabled={bookingPage === 1} className={bookingPage === 1 ? 'pointer-events-none opacity-40' : ''} onClick={(event) => { event.preventDefault(); if (bookingPage > 1) setBookingPage(bookingPage - 1); }}>
                            {language === 'ru' ? 'Назад' : 'Previous'}
                          </PaginationLink>
                        </PaginationItem>
                        <PaginationItem>
                          <PaginationLink href="#bookings" isActive size="default" onClick={(event) => event.preventDefault()}>{bookingPage}</PaginationLink>
                        </PaginationItem>
                        <PaginationItem>
                          <PaginationLink href="#bookings" size="default" aria-label={language === 'ru' ? 'Следующая страница заявок' : 'Next booking page'} aria-disabled={bookingPage >= bookingPageCount} className={bookingPage >= bookingPageCount ? 'pointer-events-none opacity-40' : ''} onClick={(event) => { event.preventDefault(); if (bookingPage < bookingPageCount) setBookingPage(bookingPage + 1); }}>
                            {language === 'ru' ? 'Вперёд' : 'Next'}
                          </PaginationLink>
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'schedule' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Контроль расписания' : 'Schedule control'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Доступность для записи' : 'Booking availability'}</h3>
            </div>
            <p style={{ color: 'hsl(var(--muted-foreground))', marginBottom: '2rem', fontSize: '0.875rem' }}>
              {language === 'ru'
                ? 'Выделяйте несколько дней и одним действием открывайте или закрывайте точные рабочие часы для онлайн-записи.'
                : 'Select multiple days and open or close precise working hours in one action.'}
            </p>
            <ScheduleCalendar language={language as 'ru' | 'en'} />
          </div>
        )}

        {activeTab === 'services' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Каталог и цены' : 'Catalog and prices'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Услуги и прайс-лист' : 'Services and price list'}</h3>
            </div>
            <ServiceManager language={language as 'ru' | 'en'} />
          </div>
        )}

        {activeTab === 'payment' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Оплата вручную' : 'Manual payment'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Предоплата, чек и политика' : 'Deposit, receipt, and policy'}</h3>
            </div>
            <ManualDepositSettingsEditor language={language as 'ru' | 'en'} />
          </div>
        )}

        {activeTab === 'settings' && (
          <div>
            <section style={{ ...cardStyle, marginBottom: '2rem', borderColor: 'var(--gold-mid)' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>Homepage Inspired Mode</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Главная тема сайта' : 'Homepage visual theme'}</h3>
              <p style={{ margin: '0.75rem 0 1.25rem', maxWidth: '42rem', color: 'hsl(var(--muted-foreground))', fontSize: '0.8125rem', lineHeight: 1.6 }}>
                {language === 'ru' ? 'Выбери один режим. Изменение сохраняется в базе и сразу применяется для всех посетителей. URL-превью ?theme=... остаётся доступным для тестирования.' : 'Choose one mode. The selection is stored in the database and applies to every visitor. The ?theme=... URL preview remains available for testing.'}
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))', gap: '0.75rem' }}>
                {[
                  { id: 'original' as const, title: 'Original', description: language === 'ru' ? 'Спокойная базовая версия' : 'The original clean layout', accent: 'hsl(220 12% 45%)' },
                  { id: 'new-year' as const, title: 'New Year Inspired', description: language === 'ru' ? 'Midnight green и champagne gold' : 'Midnight green and champagne gold', accent: 'hsl(42 55% 52%)' },
                  { id: 'gta' as const, title: 'GTA / Vice City Inspired', description: language === 'ru' ? 'Неон, coral и teal' : 'Neon, coral, and teal', accent: 'hsl(174 72% 42%)' },
                ].map(option => {
                  const checked = homepageTheme === option.id;
                  return <label key={option.id} style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', padding: '1rem', cursor: saveHomepageThemeMutation.isPending ? 'wait' : 'pointer', background: checked ? 'hsl(var(--secondary))' : 'transparent', border: checked ? `1px solid ${option.accent}` : '1px solid hsl(var(--border))', transition: 'background-color 180ms ease, border-color 180ms ease' }}>
                    <input type="checkbox" checked={checked} disabled={saveHomepageThemeMutation.isPending} onChange={() => { if (!checked) saveHomepageThemeMutation.mutate({ theme: option.id }); }} style={{ width: '1.05rem', height: '1.05rem', marginTop: '0.12rem', accentColor: option.accent }} aria-label={option.title} />
                    <span><strong style={{ display: 'block', fontFamily: "'Playfair Display', serif", fontSize: '1rem' }}>{option.title}</strong><span style={{ display: 'block', marginTop: '0.3rem', color: 'hsl(var(--muted-foreground))', fontSize: '0.7rem', lineHeight: 1.4 }}>{option.description}</span>{checked && <span style={{ display: 'block', marginTop: '0.55rem', color: option.accent, fontSize: '0.6rem', letterSpacing: '0.12em', textTransform: 'uppercase' }}>{language === 'ru' ? 'Активна для сайта' : 'Active on website'}</span>}</span>
                  </label>;
                })}
              </div>
            </section>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Автоматизация' : 'Automation'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Настройки напоминаний' : 'Reminder settings'}</h3>
            </div>
            <BookingReminderSettingsEditor language={language as 'ru' | 'en'} />
          </div>
        )}

        {activeTab === 'calendar' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'План визитов' : 'Visit plan'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Календарь клиентов' : 'Client calendar'}</h3>
            </div>
            <p style={{ color: 'hsl(var(--muted-foreground))', marginBottom: '2rem', fontSize: '0.875rem' }}>
              {language === 'ru'
                ? 'Выберите дату, чтобы увидеть записи клиентов и их текущий статус.'
                : 'Select a date to see client bookings and their current status.'}
            </p>
            {bookingsLoading ? (
              <p style={labelStyle}>{language === 'ru' ? 'Загрузка заявок...' : 'Loading bookings...'}</p>
            ) : bookingsError ? (
              <p style={{ ...labelStyle, color: 'hsl(0, 60%, 50%)' }}>{language === 'ru' ? 'Не удалось загрузить заявки. Обновите страницу.' : 'Bookings could not be loaded. Refresh the page.'}</p>
            ) : (
              <BookingCalendar language={language as 'ru' | 'en'} bookings={bookings ?? []} />
            )}
          </div>
        )}

        {activeTab === 'clients' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Рабочая память' : 'Working memory'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Клиенты' : 'Clients'}</h3>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(10rem, 1fr))', gap: '0.75rem', marginBottom: '1.5rem' }}>
              {[
                { label: language === 'ru' ? 'Всего клиентов' : 'Total clients', value: clientStats?.totalClients ?? 0, color: 'var(--gold-mid)' },
                { label: language === 'ru' ? 'Новых в этом месяце' : 'New this month', value: clientStats?.newThisMonth ?? 0, color: statusColors.confirmed },
                { label: language === 'ru' ? 'Повторные клиенты' : 'Repeat clients', value: clientStats?.repeatClients ?? 0, color: statusColors.completed },
                { label: language === 'ru' ? 'Средний чек' : 'Average check', value: `${(clientStats?.averageCheckAmd ?? 0).toLocaleString()} ֏`, color: statusColors.pending },
                { label: language === 'ru' ? 'Всего визитов' : 'Total visits', value: clientStats?.totalVisits ?? 0, color: 'hsl(275 45% 52%)' },
                { label: language === 'ru' ? 'Завершённых визитов' : 'Completed visits', value: clientStats?.completedVisits ?? 0, color: statusColors.completed },
                { label: language === 'ru' ? 'Выручка по завершённым' : 'Completed revenue', value: `${(clientStats?.totalRevenueAmd ?? 0).toLocaleString()} ֏`, color: 'hsl(160 45% 40%)' },
              ].map(stat => <div key={stat.label} style={{ ...cardStyle, padding: '1rem' }}><p style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.65rem', color: stat.color, margin: '0 0 0.2rem' }}>{stat.value}</p><p style={{ ...labelStyle, margin: 0, fontSize: '0.5rem' }}>{stat.label}</p></div>)}
            </div>
            <div style={{ marginBottom: '1.5rem', padding: '1rem', border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.8rem', color: 'var(--gold-mid)', fontSize: '0.5625rem' }}>{language === 'ru' ? 'Новая запись в базе' : 'New client record'}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))', gap: '0.9rem 1.25rem' }}>
                {([
                  ['name', language === 'ru' ? 'Имя *' : 'Name *', 'Имя клиента'],
                  ['phone', language === 'ru' ? 'Телефон *' : 'Phone *', '+374...'],
                  ['email', 'Email', 'email@example.com'],
                  ['birthday', language === 'ru' ? 'Дата рождения' : 'Birthday', ''],
                  ['instagram', 'Instagram', '@username'],
                ] as const).map(([key, label, placeholder]) => <label key={key} style={{ display: 'grid', gap: '0.45rem' }}><span style={{ ...labelStyle, fontSize: '0.5rem' }}>{label}</span><input type={key === 'birthday' ? 'date' : key === 'email' ? 'email' : 'text'} value={manualClientForm[key]} placeholder={placeholder} onChange={event => setManualClientForm(current => ({ ...current, [key]: event.target.value }))} style={{ ...inputStyle, border: '1px solid hsl(var(--border))', padding: '0.625rem 0.75rem' }} /></label>)}
                <label style={{ display: 'grid', gap: '0.45rem', gridColumn: '1 / -1' }}><span style={{ ...labelStyle, fontSize: '0.5rem' }}>{language === 'ru' ? 'Короткая заметка' : 'Quick note'}</span><textarea value={manualClientForm.stylistNotes} placeholder={language === 'ru' ? 'Предпочтения или важная информация' : 'Preferences or useful information'} onChange={event => setManualClientForm(current => ({ ...current, stylistNotes: event.target.value }))} rows={2} style={{ ...inputStyle, resize: 'vertical', border: '1px solid hsl(var(--border))', padding: '0.625rem 0.75rem' }} /></label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginTop: '1rem' }}><p style={{ margin: 0, color: 'hsl(var(--muted-foreground))', fontSize: '0.75rem' }}>{language === 'ru' ? 'Телефон используется для защиты от дублей.' : 'Phone is used to prevent duplicates.'}</p><button type="button" className="btn-primary" disabled={createClientMutation.isPending || !manualClientForm.name.trim() || manualClientForm.phone.trim().length < 5} onClick={() => createClientMutation.mutate(manualClientForm)}>{createClientMutation.isPending ? (language === 'ru' ? 'Сохраняю...' : 'Saving...') : (language === 'ru' ? 'Добавить клиента' : 'Add client')}</button></div>
            </div>
            <div style={{ marginBottom: '1.5rem', padding: '1rem', border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
              <label style={{ display: 'grid', gap: '0.55rem' }}><span style={{ ...labelStyle, fontSize: '0.5625rem' }}>{language === 'ru' ? 'Найти клиента' : 'Find a client'}</span><input value={clientSearch} onChange={event => setClientSearch(event.target.value)} placeholder={language === 'ru' ? 'Имя, телефон или email' : 'Name, phone, or email'} style={{ ...inputStyle, border: '1px solid hsl(var(--border))', padding: '0.625rem 0.75rem' }} /></label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginTop: '0.8rem', cursor: 'pointer', color: 'hsl(var(--foreground))', fontSize: '0.72rem' }}><input type="checkbox" checked={bonusOnlyClients} onChange={event => setBonusOnlyClients(event.target.checked)} style={{ width: '1rem', height: '1rem', accentColor: 'hsl(43 75% 42%)' }} />{language === 'ru' ? 'Только доступен бонус' : 'Reward available only'}</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginTop: '0.55rem', cursor: 'pointer', color: 'hsl(var(--foreground))', fontSize: '0.72rem' }}><input type="checkbox" checked={loyaltyOnlyClients} onChange={event => setLoyaltyOnlyClients(event.target.checked)} style={{ width: '1rem', height: '1rem', accentColor: 'hsl(43 75% 42%)' }} />{language === 'ru' ? 'Только участники loyalty' : 'Loyalty members only'}</label>
              <label style={{ display: 'grid', gap: '0.4rem', marginTop: '0.8rem', maxWidth: '22rem' }}><span style={{ ...labelStyle, fontSize: '0.5rem' }}>{language === 'ru' ? 'Сортировка клиентов' : 'Client sorting'}</span><select value={clientSort} onChange={event => setClientSort(event.target.value as 'none' | 'visitsDesc')} style={{ ...inputStyle, border: '1px solid hsl(var(--border))', padding: '0.625rem 0.75rem', background: 'hsl(var(--background))' }}><option value="none">{language === 'ru' ? 'Без сортировки' : 'Default order'}</option><option value="visitsDesc">{language === 'ru' ? 'Прогресс loyalty: сначала больший' : 'Loyalty progress: highest first'}</option></select></label>
              {clientDirectoryLoading ? <p style={{ ...labelStyle, margin: '0.85rem 0 0', fontSize: '0.5625rem' }}>{language === 'ru' ? 'Загружаю клиентов...' : 'Loading clients...'}</p> : visibleClientDirectory.length === 0 ? <p style={{ ...labelStyle, margin: '0.85rem 0 0', fontSize: '0.5625rem' }}>{language === 'ru' ? 'Клиенты не найдены' : 'No clients found'}</p> : <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.85rem', maxHeight: '16rem', overflowY: 'auto' }}>{visibleClientDirectory.map(client => <div key={client.id} role="button" tabIndex={0} onClick={() => setSelectedClientId(client.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedClientId(client.id); } }} style={{ textAlign: 'left', padding: '0.7rem 0.75rem', background: client.loyaltyRewardAvailable > 0 ? 'hsl(43 85% 52% / 0.12)' : selectedClientId === client.id ? 'hsl(var(--secondary))' : 'transparent', color: 'hsl(var(--foreground))', border: `1px solid ${client.loyaltyRewardAvailable > 0 ? 'hsl(43 85% 52% / 0.65)' : 'hsl(var(--border))'}`, cursor: 'pointer' }}><span style={{ display: 'block', fontFamily: "'Playfair Display', serif", fontWeight: 700, color: client.loyaltyRewardAvailable > 0 ? 'hsl(43 70% 35%)' : 'hsl(var(--foreground))' }}>{client.name}{client.loyaltyRewardAvailable > 0 && <span aria-label={language === 'ru' ? 'Бонус доступен' : 'Reward available'} title={language === 'ru' ? 'Бонус доступен' : 'Reward available'} style={{ marginLeft: '0.45rem', color: 'hsl(43 75% 38%)', fontSize: '0.85rem' }}>★</span>}</span><span style={{ ...labelStyle, display: 'block', marginTop: '0.2rem', fontSize: '0.5625rem', color: client.loyaltyRewardAvailable > 0 ? 'hsl(43 70% 35%)' : undefined }}>{client.phone}{client.email ? ` · ${client.email}` : ''}{client.loyaltyRegistered ? ` · LOYALTY · ${client.loyaltyVisitCount}/5 ${language === 'ru' ? 'визитов' : 'visits'}` : ''}{client.loyaltyRewardAvailable > 0 ? ` · ${language === 'ru' ? 'БОНУС ДОСТУПЕН' : 'REWARD AVAILABLE'}` : ''}</span>{client.loyaltyRewardAvailable > 0 && client.loyaltyRewardExpiresAt && <span style={{ display: 'block', marginTop: '0.35rem', color: client.loyaltyRewardsExpiringSoon > 0 ? 'hsl(0 65% 48%)' : 'hsl(43 70% 35%)', fontSize: '0.65rem', fontWeight: 700 }}>{client.loyaltyRewardsExpiringSoon > 0 ? (language === 'ru' ? `Использовать до ${new Date(client.loyaltyRewardExpiresAt).toLocaleDateString('ru-RU')}` : `Use by ${new Date(client.loyaltyRewardExpiresAt).toLocaleDateString('en-GB')}`) : (language === 'ru' ? `Действует до ${new Date(client.loyaltyRewardExpiresAt).toLocaleDateString('ru-RU')}` : `Valid until ${new Date(client.loyaltyRewardExpiresAt).toLocaleDateString('en-GB')}`)}</span>}{client.loyaltyRewardAvailable > 0 && <button type="button" className="btn-primary" onClick={event => { event.stopPropagation(); if (window.confirm(language === 'ru' ? `Списать бонус у клиента «${client.name}»?` : `Redeem a reward for “${client.name}”?`)) redeemLoyaltyRewardMutation.mutate({ clientId: client.id }); }} disabled={redeemLoyaltyRewardMutation.isPending} style={{ marginTop: '0.6rem', padding: '0.45rem 0.65rem', fontSize: '0.5625rem', background: 'hsl(43 75% 42%)', color: '#fff' }}>{redeemLoyaltyRewardMutation.isPending ? '…' : (language === 'ru' ? 'Списать бонус' : 'Redeem reward')}</button>}</div>)}</div>}
            </div>
            {!selectedClientId ? <p style={{ maxWidth: '38rem', padding: '1rem', borderLeft: '2px solid var(--gold-mid)', background: 'hsl(var(--secondary))', color: 'hsl(var(--muted-foreground))', fontSize: '0.875rem', lineHeight: 1.6 }}>{language === 'ru' ? 'В этом списке показываются все клиенты. Блок с пятью визитами и бонусами отображается только в карточке клиента, который зарегистрировал карту лояльности.' : 'This list includes all clients. The five-visit reward block appears only inside a client card when a loyalty card is registered.'}</p> : <ClientMemoryPanel clientId={selectedClientId} language={language as 'ru' | 'en'} onClose={() => setSelectedClientId(null)} onDeleted={() => { void utils.admin.clientDirectory.invalidate(); void utils.admin.clientStats.invalidate(); }} />}
          </div>
        )}

        {activeTab === 'news' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Личные новости' : 'Personal notice'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Новости и отпуск' : 'News and vacation'}</h3>
            </div>
            <p style={{ color: 'hsl(var(--muted-foreground))', marginBottom: '1.5rem', fontSize: '0.875rem', lineHeight: 1.6 }}>
              {language === 'ru'
                ? 'Создайте двуязычную афишу, задайте период и опубликуйте её. Она появится справа в первом экране сайта только в активные даты.'
                : 'Create a bilingual notice, set its dates, and publish it. It appears on the right side of the home hero only during its active period.'}
            </p>
            <AnnouncementManager language={language as 'ru' | 'en'} />
          </div>
        )}

        {activeTab === 'crm' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Коммуникации' : 'Communication'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Email CRM для клиентов' : 'Client email CRM'}</h3>
            </div>
            <CrmManager language={language as 'ru' | 'en'} />
          </div>
        )}

        {activeTab === 'reviews' && (
          <div>
            <div style={{ marginBottom: '1.25rem' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Репутация' : 'Reputation'}</p>
              <h3 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Отзывы клиентов' : 'Client reviews'}</h3>
            </div>
            {reviewRequestsLoading ? (
              <div aria-live="polite" style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <Loader2 size={18} className="animate-spin" color="var(--gold-mid)" />
                <p style={{ ...labelStyle, margin: 0 }}>{language === 'ru' ? 'Загружаю историю запросов...' : 'Loading request history...'}</p>
              </div>
            ) : reviewRequestsError ? (
              <p style={{ ...labelStyle, color: 'hsl(0, 60%, 50%)' }}>{language === 'ru' ? 'Не удалось загрузить историю запросов. Обновите страницу.' : 'Could not load request history. Refresh the page.'}</p>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(10rem, 1fr))', gap: '0.75rem', marginBottom: '1.5rem' }}>
                  {[
                    { label: language === 'ru' ? 'Отправлено' : 'Sent', value: reviewRequestStats?.sent ?? 0, color: 'var(--gold-mid)' },
                    { label: language === 'ru' ? 'Получено отзывов' : 'Reviews received', value: reviewRequestStats?.received ?? 0, color: statusColors.confirmed },
                    { label: language === 'ru' ? 'Ожидают ответа' : 'Awaiting response', value: reviewRequestStats?.awaiting ?? 0, color: statusColors.pending },
                  ].map(stat => (
                    <div key={stat.label} style={{ ...cardStyle, padding: '1rem' }}>
                      <p style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.85rem', color: stat.color, margin: '0 0 0.2rem' }}>{stat.value}</p>
                      <p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{stat.label}</p>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem', paddingBottom: '1rem', borderBottom: '1px solid hsl(var(--border))' }}>
                  <div>
                    <p style={{ ...labelStyle, margin: '0 0 0.5rem', fontSize: '0.5625rem' }}>{language === 'ru' ? 'Статус запроса' : 'Request status'}</p>
                    <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap' }}>
                      {([
                        { id: 'all', label: language === 'ru' ? 'Все' : 'All' },
                        { id: 'awaiting', label: language === 'ru' ? 'Ожидают' : 'Awaiting' },
                        { id: 'received', label: language === 'ru' ? 'Получены' : 'Received' },
                      ] as { id: ReviewRequestStatusFilter; label: string }[]).map(filter => (
                        <button key={filter.id} onClick={() => setReviewRequestStatusFilter(filter.id)} aria-pressed={reviewRequestStatusFilter === filter.id} style={{ ...labelStyle, fontSize: '0.5625rem', padding: '0.5rem 0.625rem', color: reviewRequestStatusFilter === filter.id ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))', background: reviewRequestStatusFilter === filter.id ? 'hsl(var(--secondary))' : 'transparent', border: '1px solid hsl(var(--border))', cursor: 'pointer' }}>{filter.label}</button>
                      ))}
                    </div>
                  </div>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: '12rem' }}>
                    <span style={{ ...labelStyle, fontSize: '0.5625rem' }}>{language === 'ru' ? 'Сортировка' : 'Sort'}</span>
                    <select value={reviewRequestSort} onChange={event => setReviewRequestSort(event.target.value as ReviewRequestSort)} style={{ color: 'hsl(var(--foreground))', backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 0, padding: '0.625rem 0.75rem', fontFamily: "'Inter', sans-serif", fontSize: '0.75rem' }}>
                      <option value="sentDesc">{language === 'ru' ? 'Сначала новые' : 'Newest sent first'}</option>
                      <option value="sentAsc">{language === 'ru' ? 'Сначала ранние' : 'Oldest sent first'}</option>
                      <option value="receivedDesc">{language === 'ru' ? 'Сначала полученные отзывы' : 'Received reviews first'}</option>
                    </select>
                  </label>
                  <button type="button" className="btn-outline" onClick={exportReviewRequestsCsv} disabled={visibleReviewRequests.length === 0} style={{ fontSize: '0.5625rem', padding: '0.625rem 0.9rem' }}>
                    {language === 'ru' ? 'Скачать CSV' : 'Download CSV'}
                  </button>
                </div>
                {visibleReviewRequests.length === 0 ? <p style={labelStyle}>{language === 'ru' ? 'Запросов с таким статусом пока нет' : 'No requests match this status yet'}</p> : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '2.5rem' }}>
                    {visibleReviewRequests.map(request => (
                      <div key={request.id} style={{ ...cardStyle, padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        <div>
                          <p style={{ fontFamily: "'Playfair Display', serif", fontWeight: 700, margin: '0 0 0.25rem', color: 'hsl(var(--foreground))' }}>{request.clientName}</p>
                          <p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{request.referenceNumber} · {new Date(request.sentAt).toLocaleDateString(language === 'ru' ? 'ru-RU' : 'en-US')}</p>
                        </div>
                        <span style={{ ...labelStyle, fontSize: '0.5625rem', color: request.status === 'received' ? statusColors.confirmed : statusColors.pending, border: `1px solid ${request.status === 'received' ? statusColors.confirmed : statusColors.pending}`, padding: '0.25rem 0.625rem' }}>
                          {request.status === 'received' ? (language === 'ru' ? 'Отзыв получен' : 'Review received') : (language === 'ru' ? 'Ожидает ответа' : 'Awaiting response')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {(reviewRequestPageData?.total ?? 0) > 0 && (
                  <div style={{ display: 'grid', gap: '0.6rem', justifyItems: 'center', marginTop: '-1.5rem', marginBottom: '1rem' }}>
                    <p aria-live="polite" style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>
                      {language === 'ru'
                        ? `Страница ${reviewRequestPage} из ${reviewRequestPageCount} · всего ${reviewRequestPageData?.total ?? 0}`
                        : `Page ${reviewRequestPage} of ${reviewRequestPageCount} · ${reviewRequestPageData?.total ?? 0} total`}
                    </p>
                    <Pagination aria-label={language === 'ru' ? 'Страницы запросов на отзыв' : 'Review request pages'}>
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationLink href="#reviews" size="default" aria-label={language === 'ru' ? 'Предыдущая страница запросов на отзыв' : 'Previous review request page'} aria-disabled={reviewRequestPage === 1} className={reviewRequestPage === 1 ? 'pointer-events-none opacity-40' : ''} onClick={(event) => { event.preventDefault(); if (reviewRequestPage > 1) setReviewRequestPage(reviewRequestPage - 1); }}>
                            {language === 'ru' ? 'Назад' : 'Previous'}
                          </PaginationLink>
                        </PaginationItem>
                        <PaginationItem>
                          <PaginationLink href="#reviews" isActive size="default" onClick={(event) => event.preventDefault()}>{reviewRequestPage}</PaginationLink>
                        </PaginationItem>
                        <PaginationItem>
                          <PaginationLink href="#reviews" size="default" aria-label={language === 'ru' ? 'Следующая страница запросов на отзыв' : 'Next review request page'} aria-disabled={reviewRequestPage >= reviewRequestPageCount} className={reviewRequestPage >= reviewRequestPageCount ? 'pointer-events-none opacity-40' : ''} onClick={(event) => { event.preventDefault(); if (reviewRequestPage < reviewRequestPageCount) setReviewRequestPage(reviewRequestPage + 1); }}>
                            {language === 'ru' ? 'Вперёд' : 'Next'}
                          </PaginationLink>
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  </div>
                )}
              </>
            )}
            <div style={{ marginTop: '2.5rem', paddingTop: '1.5rem', borderTop: '1px solid hsl(var(--border))' }}>
              <p style={{ ...labelStyle, margin: '0 0 0.4rem', color: 'var(--gold-mid)' }}>{language === 'ru' ? 'Ручная модерация' : 'Manual moderation'}</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '1rem' }}>
                <div>
                  <h4 style={{ margin: 0, fontStyle: 'italic' }}>{language === 'ru' ? 'Отзывы клиентов' : 'Client reviews'}</h4>
                  <p style={{ margin: '0.45rem 0 0', color: 'hsl(var(--muted-foreground))', fontSize: '0.8rem' }}>{language === 'ru' ? 'Новые отзывы не публикуются автоматически. Сначала проверьте текст, затем одобрите его.' : 'New reviews are never published automatically. Check the text first, then approve it.'}</p>
                </div>
                <div style={{ ...cardStyle, padding: '0.8rem 1rem', minWidth: '8.5rem', borderColor: (allReviews?.filter(review => review.moderationStatus === 'pending' || (!review.moderationStatus && review.isPublished !== 'yes')).length ?? 0) > 0 ? statusColors.pending : 'hsl(var(--border))' }}>
                  <p style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.5rem', color: 'var(--gold-mid)', margin: 0 }}>{allReviews?.filter(review => review.moderationStatus === 'pending' || (!review.moderationStatus && review.isPublished !== 'yes')).length ?? 0}</p>
                  <p style={{ ...labelStyle, margin: '0.2rem 0 0', fontSize: '0.5rem' }}>{language === 'ru' ? 'На проверке' : 'Pending review'}</p>
                </div>
              </div>
              {!allReviews?.length ? <p style={labelStyle}>{language === 'ru' ? 'Новых отзывов пока нет' : 'No reviews yet'}</p> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {allReviews.map(review => {
                  const status = review.moderationStatus ?? (review.isPublished === 'yes' ? 'approved' : 'pending');
                  const isEditing = editingReviewId === review.id;
                  return <div key={review.id} style={{ ...cardStyle, borderLeft: `3px solid ${status === 'approved' ? statusColors.confirmed : status === 'rejected' ? statusColors.declined : statusColors.pending}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
                      <div><p style={{ fontFamily: "'Playfair Display', serif", fontSize: '1rem', fontWeight: 700, color: 'hsl(var(--foreground))', margin: '0 0 0.25rem' }}>{review.clientName}</p><p style={{ ...labelStyle, margin: 0, fontSize: '0.5625rem' }}>{review.referenceNumber} · {new Date(review.createdAt).toLocaleDateString()}</p></div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}><span style={{ color: 'var(--gold-mid)', fontSize: '0.875rem' }}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span><span style={{ ...labelStyle, fontSize: '0.5625rem', color: status === 'approved' ? statusColors.confirmed : status === 'rejected' ? statusColors.declined : statusColors.pending, border: `1px solid ${status === 'approved' ? statusColors.confirmed : status === 'rejected' ? statusColors.declined : statusColors.pending}`, padding: '0.25rem 0.625rem' }}>{status === 'approved' ? (language === 'ru' ? 'Опубликован' : 'Published') : status === 'rejected' ? (language === 'ru' ? 'Скрыт' : 'Hidden') : (language === 'ru' ? 'На проверке' : 'Pending review')}</span></div>
                    </div>
                    {isEditing ? <div style={{ display: 'grid', gap: '0.75rem' }}><label style={{ ...labelStyle, fontSize: '0.5rem' }}>{language === 'ru' ? 'Оценка' : 'Rating'}<select value={editingReviewRating} onChange={event => setEditingReviewRating(Number(event.target.value))} style={{ display: 'block', marginTop: '0.4rem', padding: '0.55rem', background: 'hsl(var(--background))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}>{[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} / 5</option>)}</select></label><textarea value={editingReviewText} onChange={event => setEditingReviewText(event.target.value)} rows={4} maxLength={1000} placeholder={language === 'ru' ? 'Текст отзыва' : 'Review text'} style={{ ...inputStyle, width: '100%', resize: 'vertical', border: '1px solid hsl(var(--border))', padding: '0.75rem' }} /><div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}><button type="button" className="btn-primary" disabled={updateReviewMutation.isPending} onClick={() => updateReviewMutation.mutate({ id: review.id, rating: editingReviewRating, text: editingReviewText.trim() || null })}>{language === 'ru' ? 'Сохранить изменения' : 'Save changes'}</button><button type="button" className="btn-outline" onClick={() => setEditingReviewId(null)}>{language === 'ru' ? 'Отмена' : 'Cancel'}</button></div></div> : <>{review.text && <p style={{ fontSize: '0.875rem', color: 'hsl(var(--muted-foreground))', fontStyle: 'italic', marginBottom: '1rem' }}>&quot;{review.text}&quot;</p>}<div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}><button type="button" className="btn-outline" style={{ fontSize: '0.5625rem', padding: '0.5rem 1rem' }} onClick={() => { setEditingReviewId(review.id); setEditingReviewRating(review.rating); setEditingReviewText(review.text ?? ''); }}>{language === 'ru' ? 'Исправить' : 'Edit'}</button><button type="button" className={status === 'approved' ? 'btn-outline' : 'btn-primary'} style={{ fontSize: '0.5625rem', padding: '0.5rem 1rem' }} onClick={() => publishReviewMutation.mutate({ id: review.id, publish: status !== 'approved' })} disabled={publishReviewMutation.isPending}>{status === 'approved' ? (language === 'ru' ? 'Скрыть' : 'Hide') : (language === 'ru' ? 'Одобрить и показать' : 'Approve & show')}</button></div></>}
                  </div>;
                })}
              </div>
            )}
            </div>
            <ReviewRequestTemplateEditor language={language as 'ru' | 'en'} />
          </div>
        )}
      </div>
    </div>
  );
}
