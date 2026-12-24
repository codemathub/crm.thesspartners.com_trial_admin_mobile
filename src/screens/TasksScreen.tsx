import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
  Platform,
  StatusBar as RNStatusBar,
  KeyboardAvoidingView,
} from 'react-native';

const STATUSBAR_HEIGHT = Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight || 0, 38) : 0;
import { Ionicons } from '@expo/vector-icons';
import { themeTokens } from '../theme/tokens';
import {
  mobileApi,
  MobileTask,
  onDataMutated,
} from '../services/api';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { SearchableSelectDropdown } from '../components/SearchableSelectDropdown';
import { ScreenHeader } from '../components/ScreenHeader';
import { ToastHost } from '../components/ToastHost';
import { showToast } from '../utils/toast';
import { formatRoleLabel } from '../utils/terminology';

interface TasksScreenProps {
  onClose?: () => void;
  onNavigateTab?: (tab: string) => void;
  initialTaskId?: string;
  initialTask?: MobileTask | null;
  onClearInitialTaskId?: () => void;
  userRole?: string;
  currentUserId?: string;
}

export const TasksScreen: React.FC<TasksScreenProps> = ({
  onClose,
  onNavigateTab,
  initialTaskId,
  initialTask,
  onClearInitialTaskId,
  userRole = 'executive',
  currentUserId,
}) => {
  const isAdminOrSuper = userRole === 'super_admin' || userRole === 'admin';
  const [effectiveUserId, setEffectiveUserId] = useState<string>(currentUserId || '');
  const [activeTab, setActiveTab] = useState<'new' | 'in_progress' | 'completed'>('new');
  const [tasks, setTasks] = useState<MobileTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Admin Create & Assign Task
  const [createOpen, setCreateOpen] = useState(false);
  const [staffUsers, setStaffUsers] = useState<any[]>([]);
  const [staffQuery, setStaffQuery] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState('lead_assignment');
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [newSlaMinutes, setNewSlaMinutes] = useState('30');
  const [newDesc, setNewDesc] = useState('');
  const [newAssigneeId, setNewAssigneeId] = useState('');
  const [newEnquiryId, setNewEnquiryId] = useState('');
  const [newTargetClientName, setNewTargetClientName] = useState('');
  const [newTargetClientPhone, setNewTargetClientPhone] = useState('');
  const [newPropertyId, setNewPropertyId] = useState('');
  const [newMonthlyBudget, setNewMonthlyBudget] = useState('');
  const [newAssetPref, setNewAssetPref] = useState('');
  const [newLockboxTag, setNewLockboxTag] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);
  const [editingTask, setEditingTask] = useState<MobileTask | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskInstructions, setEditTaskInstructions] = useState('');
  const [editTaskPriority, setEditTaskPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);

  // Complete modal
  const [completingTask, setCompletingTask] = useState<MobileTask | null>(null);
  const [completionRemarks, setCompletionRemarks] = useState('');
  const [submittingComplete, setSubmittingComplete] = useState(false);

  // Detail view modal
  const [viewingTask, setViewingTask] = useState<MobileTask | null>(initialTask || null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tasksRes, meRes] = await Promise.all([
        mobileApi.getTasks(),
        currentUserId ? Promise.resolve(null) : mobileApi.me().catch(() => null),
      ]);
      if (meRes && (meRes.id || meRes._id)) {
        setEffectiveUserId(String(meRes.id || meRes._id));
      }
      setTasks(tasksRes.items || []);
    } catch (err: any) {
      // In case of error, show friendly warning
      console.warn('Failed to load tasks:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadDataRef = React.useRef(loadData);
  loadDataRef.current = loadData;

  useEffect(() => {
    loadDataRef.current();
    const unsubMutation = onDataMutated(() => {
      loadDataRef.current();
    });
    return () => unsubMutation();
  }, []);

  useEffect(() => {
    if (initialTask) {
      const st = String(initialTask.status || 'pending').toLowerCase();
      setActiveTab(st === 'completed' ? 'completed' : (st === 'acknowledged' || st === 'in_progress') ? 'in_progress' : 'new');
      handleOpenTaskDetail(initialTask);
      return;
    }
    if (initialTaskId && tasks.length > 0) {
      const cleanTarget = String(initialTaskId).trim();
      const found = tasks.find(
        (t) => String(t.task_id) === cleanTarget || String(t.id || (t as any)._id) === cleanTarget
      );
      if (found) {
        const st = String(found.status || 'pending').toLowerCase();
        setActiveTab(st === 'completed' ? 'completed' : (st === 'acknowledged' || st === 'in_progress') ? 'in_progress' : 'new');
        handleOpenTaskDetail(found);
        onClearInitialTaskId?.();
      }
    }
  }, [initialTask, initialTaskId, tasks]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleOpenTaskDetail = async (task: MobileTask) => {
    setViewingTask(task);
    if (String(task.status || '').toLowerCase() === 'pending') {
      try {
        const updated = await mobileApi.acknowledgeTask(task.task_id);
        setTasks((prev) => prev.map((t) => (t.task_id === task.task_id ? updated : t)));
        setViewingTask(updated);
      } catch {
        // Non-blocking if already moved
      }
    }
  };

  const handleConfirmComplete = async () => {
    if (!completingTask) return;
    setSubmittingComplete(true);
    try {
      const updated = await mobileApi.completeTask(completingTask.task_id, completionRemarks.trim() || undefined);
      showToast('Task Completed', `Task #${completingTask.task_id} marked as done.`, 'success');
      setTasks((prev) => prev.map((t) => (t.task_id === completingTask.task_id ? updated : t)));
      if (viewingTask?.task_id === completingTask.task_id) setViewingTask(updated);
      setCompletingTask(null);
      setCompletionRemarks('');
    } catch (err: any) {
      showToast('Error', err?.message || 'Could not complete task.', 'error');
    } finally {
      setSubmittingComplete(false);
    }
  };

  const newTasksCount = tasks.filter((t) => t.status === 'pending').length;
  const inProgressTasksCount = tasks.filter((t) => t.status === 'acknowledged' || t.status === 'in_progress').length;
  const completedTasksCount = tasks.filter((t) => t.status === 'completed').length;
  const filteredTasks = tasks.filter((t) => {
    const st = String(t.status || 'pending').toLowerCase();
    if (activeTab === 'new') return st === 'pending';
    if (activeTab === 'in_progress') return st === 'acknowledged' || st === 'in_progress';
    return st === 'completed';
  });

  const handleCreateTask = async () => {
    if (!newTitle.trim()) {
      showToast('Required', 'Please enter a task title.', 'error');
      return;
    }
    setCreatingTask(true);
    try {
      await mobileApi.createTask({
        title: newTitle.trim(),
        priority: newPriority,
        instructions: newDesc.trim() || undefined,
        enquiry_id: newEnquiryId.trim() || undefined,
        target_client_name: newTargetClientName.trim() || undefined,
        target_client_phone: newTargetClientPhone.trim() || undefined,
        property_id: newPropertyId.trim() || undefined,
      } as any);
      setCreateOpen(false);
      setNewTitle('');
      setNewPriority('medium');
      setNewDesc('');
      setNewEnquiryId('');
      setNewTargetClientName('');
      setNewTargetClientPhone('');
      setNewPropertyId('');
      loadData();
      showToast('Task Created', 'New task added.', 'success');
    } catch (err: any) {
      showToast('Error', err?.message || 'Could not create task.', 'error');
    } finally {
      setCreatingTask(false);
    }
  };

  if (viewingTask) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
        <ScreenHeader
          title={`Task #${viewingTask.task_id}`}
          onBack={() => {
            if (initialTask && onClose) {
              onClose();
            } else {
              setViewingTask(null);
            }
          }}
        />
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#E2E8F0', gap: 10 }}>
            <Text style={styles.modalTaskTitle}>{viewingTask.title}</Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailKey}>Status:</Text>
              <Text style={[styles.detailVal, { fontWeight: '800', color: viewingTask.status === 'completed' ? '#059669' : '#1D4ED8' }]}>
                {viewingTask.status === 'pending'
                  ? 'New'
                  : viewingTask.status === 'acknowledged' || viewingTask.status === 'in_progress'
                  ? 'In Progress'
                  : viewingTask.status === 'completed'
                  ? 'Completed'
                  : String(viewingTask.status || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailKey}>Priority:</Text>
              <Text style={[styles.detailVal, { textTransform: 'uppercase' }]}>{viewingTask.priority || 'medium'}</Text>
            </View>
            {viewingTask.target_client_name && (
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Client:</Text>
                <Text style={styles.detailVal}>{viewingTask.target_client_name}</Text>
              </View>
            )}
            {viewingTask.target_client_phone && (
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Phone:</Text>
                <Text style={styles.detailVal}>{viewingTask.target_client_phone}</Text>
              </View>
            )}
            {viewingTask.property_id && (
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Property:</Text>
                <Text style={styles.detailVal}>#{viewingTask.property_id}</Text>
              </View>
            )}
            {viewingTask.instructions && (
              <View style={{ marginTop: 4 }}>
                <Text style={styles.detailKey}>Notes / Details:</Text>
                <Text style={[styles.detailVal, { marginTop: 2 }]}>{viewingTask.instructions}</Text>
              </View>
            )}
            {viewingTask.completion_remarks && (
              <View style={{ marginTop: 4, backgroundColor: '#F0FDF4', padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#BBF7D0' }}>
                <Text style={[styles.detailKey, { color: '#166534' }]}>Completion Remarks:</Text>
                <Text style={[styles.detailVal, { color: '#166534', marginTop: 2 }]}>{viewingTask.completion_remarks}</Text>
              </View>
            )}
          </View>

          <View style={{ gap: 10, marginTop: 16 }}>
            {viewingTask.status !== 'completed' && (
              <TouchableOpacity
                style={[styles.primaryActionButton, { backgroundColor: '#059669' }]}
                onPress={() => {
                  const target = viewingTask;
                  setViewingTask(null);
                  setCompletingTask(target);
                }}
              >
                <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.primaryActionText}>Mark Complete</Text>
              </TouchableOpacity>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={[styles.secondaryActionButton, { flex: 1, borderColor: '#BFDBFE', backgroundColor: '#EFF6FF' }]}
                onPress={() => {
                  const target = viewingTask;
                  setViewingTask(null);
                  setEditingTask(target);
                  setEditTaskTitle(target.title || '');
                  setEditTaskInstructions(target.instructions || '');
                  setEditTaskPriority((target.priority as any) || 'medium');
                }}
              >
                <Ionicons name="create-outline" size={16} color="#1D4ED8" style={{ marginRight: 6 }} />
                <Text style={styles.secondaryActionText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryActionButton, { flex: 1, borderColor: '#FECACA', backgroundColor: '#FEF2F2' }]}
                onPress={() => {
                  const target = viewingTask;
                  Alert.alert('Delete Task', `Delete task "${target.title}"?`, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await mobileApi.deleteTask(target.task_id);
                          setViewingTask(null);
                          showToast('Task Deleted', 'Task removed.', 'success');
                          loadData();
                        } catch (e: any) {
                          showToast('Error', e?.message || 'Could not delete task', 'error');
                        }
                      },
                    },
                  ]);
                }}
              >
                <Ionicons name="trash-outline" size={16} color="#DC2626" style={{ marginRight: 6 }} />
                <Text style={[styles.secondaryActionText, { color: '#DC2626' }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
        <ToastHost />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        {onClose ? (
          <TouchableOpacity onPress={onClose} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color={themeTokens.colors.primaryDark} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
        <Text style={styles.topBarTitle}>Tasks</Text>
        <TouchableOpacity
          onPress={() => setCreateOpen(true)}
          style={{ backgroundColor: '#1D4ED8', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          <Ionicons name="add" size={15} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Create</Text>
        </TouchableOpacity>
      </View>

      {/* 3 Stage Tabs: New | In Progress | Completed */}
      <View style={[styles.tabsRow, { gap: 8 }]}>
        {[
          { id: 'new' as const, label: 'New', count: newTasksCount },
          { id: 'in_progress' as const, label: 'In Progress', count: inProgressTasksCount },
          { id: 'completed' as const, label: 'Completed', count: completedTasksCount },
        ].map((tab) => {
          const isAct = activeTab === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              onPress={() => setActiveTab(tab.id)}
              style={[styles.tabPill, { flex: 1, justifyContent: 'center' }, isAct && styles.tabPillActive]}
              activeOpacity={0.82}
            >
              <Text style={[styles.tabPillText, isAct && styles.tabPillTextActive]} numberOfLines={1}>
                {tab.label}
              </Text>
              <View style={[styles.tabCountBadge, isAct && styles.tabCountBadgeActive]}>
                <Text style={[styles.tabCountText, isAct && styles.tabCountTextActive]}>{tab.count}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        {loading && !refreshing && (
          <ActivityIndicator size="small" color={themeTokens.colors.primaryDark} style={{ marginVertical: 20 }} />
        )}

        <View style={{ gap: 10 }}>
          {filteredTasks.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="checkbox-outline" size={32} color="#9CA3AF" />
              <Text style={styles.emptyTitle}>
                {activeTab === 'new' ? 'No New Tasks' : activeTab === 'in_progress' ? 'No Tasks In Progress' : 'No Completed Tasks'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {activeTab === 'new' ? 'Tap + Create above to add a task.' : 'Tasks in this stage will appear here.'}
              </Text>
            </View>
          ) : (
            filteredTasks.map((task) => {
              const isPending = task.status === 'pending';
              const isInProg = task.status === 'acknowledged' || task.status === 'in_progress';
              const isDone = task.status === 'completed';

              const pr = String(task.priority || 'medium').toLowerCase();
              const prBg = pr === 'urgent' ? '#FEE2E2' : pr === 'high' ? '#FEF3C7' : pr === 'low' ? '#F1F5F9' : '#EFF6FF';
              const prBrd = pr === 'urgent' ? '#FECACA' : pr === 'high' ? '#FDE68A' : pr === 'low' ? '#E2E8F0' : '#BFDBFE';
              const prCol = pr === 'urgent' ? '#DC2626' : pr === 'high' ? '#B45309' : pr === 'low' ? '#475569' : '#1D4ED8';

              return (
                <TouchableOpacity
                  key={task.id}
                  onPress={() => handleOpenTaskDetail(task)}
                  activeOpacity={0.85}
                  style={[styles.directiveCard, { padding: 12, paddingTop: 16, overflow: 'hidden', position: 'relative' }]}
                >
                  {/* Top-Center Notch: Priority */}
                  <View style={{ position: 'absolute', top: 0, alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 2, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, backgroundColor: prBg, borderWidth: 1, borderTopWidth: 0, borderColor: prBrd }}>
                    <Text style={{ fontSize: 9, fontWeight: '800', color: prCol, textTransform: 'uppercase' }}>{pr}</Text>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={[styles.directiveTitle, { fontSize: 14, flex: 1, marginBottom: 0 }]} numberOfLines={1}>
                      {task.title}
                    </Text>
                    <View
                      style={[
                        styles.statusPill,
                        { marginBottom: 0 },
                        isDone && { backgroundColor: '#DEF7EC' },
                        isInProg && { backgroundColor: '#DBEAFE' },
                      ]}
                    >
                      <View
                        style={[
                          styles.statusDot,
                          isDone && { backgroundColor: '#059669' },
                          isInProg && { backgroundColor: '#1D4ED8' },
                        ]}
                      />
                      <Text
                        style={[
                          styles.statusPillText,
                          isDone && { color: '#03543F' },
                          isInProg && { color: '#1D4ED8' },
                        ]}
                      >
                        {isPending ? 'New' : isInProg ? 'In Progress' : 'Completed'}
                      </Text>
                    </View>
                  </View>

                  {(task.target_client_name || task.instructions || task.property_id) ? (
                    <Text style={{ fontSize: 12, color: '#64748B', marginTop: 4 }} numberOfLines={1}>
                      {[task.target_client_name, task.property_id ? `#${task.property_id}` : '', task.instructions].filter(Boolean).join(' • ')}
                    </Text>
                  ) : null}

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                    <Text style={styles.timestampText}>
                      {new Date(task.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} • {new Date(task.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#1D4ED8' }}>Open →</Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* FULL-SCREEN: Edit Task (Admin / Super Admin) */}
      {editingTask && (
        <Modal visible={Boolean(editingTask)} animationType="slide" onRequestClose={() => setEditingTask(null)}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScreenHeader title={`Edit Task #${editingTask.task_id}`} onBack={() => setEditingTask(null)} />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Title *</Text>
              <TextInput
                style={[styles.modalTextInput, { minHeight: 44 }]}
                value={editTaskTitle}
                onChangeText={setEditTaskTitle}
                placeholder="Task title..."
              />
              <Text style={[styles.inputLabel, { marginTop: 12 }]}>Priority</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setEditTaskPriority(p)}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 8,
                      alignItems: 'center',
                      backgroundColor: editTaskPriority === p ? '#1D4ED8' : '#F1F5F9',
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: editTaskPriority === p ? '#FFFFFF' : '#334155', textTransform: 'uppercase' }}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.inputLabel}>Instructions</Text>
              <TextInput
                style={[styles.modalTextInput, { minHeight: 96, textAlignVertical: 'top' }]}
                value={editTaskInstructions}
                onChangeText={setEditTaskInstructions}
                multiline
                placeholder="Instructions..."
              />
              <TouchableOpacity
                style={[styles.primaryActionButton, { marginTop: 16, opacity: savingTaskEdit ? 0.6 : 1 }]}
                disabled={savingTaskEdit}
                onPress={async () => {
                  if (!editTaskTitle.trim()) {
                    showToast('Title Required', 'Please enter a task title.', 'error');
                    return;
                  }
                  setSavingTaskEdit(true);
                  try {
                    await mobileApi.updateTask(editingTask.task_id, {
                      title: editTaskTitle.trim(),
                      instructions: editTaskInstructions.trim(),
                      priority: editTaskPriority,
                    });
                    setEditingTask(null);
                    showToast('Task Updated', 'Changes saved.', 'success');
                    loadData();
                  } catch (e: any) {
                    showToast('Error', e?.message || 'Could not update task', 'error');
                  } finally {
                    setSavingTaskEdit(false);
                  }
                }}
              >
                <Text style={styles.primaryActionText}>{savingTaskEdit ? 'Saving...' : 'Save Changes'}</Text>
              </TouchableOpacity>
            </ScrollView>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* FULL-SCREEN: Complete Task */}
      {completingTask && (
        <Modal visible={Boolean(completingTask)} animationType="slide" onRequestClose={() => setCompletingTask(null)}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScreenHeader title={`Complete Task #${completingTask.task_id}`} onBack={() => setCompletingTask(null)} />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTaskTitle}>{completingTask.title}</Text>
              <Text style={styles.inputLabel}>Completion Remarks</Text>
              <TextInput
                style={[styles.modalTextInput, { minHeight: 96, textAlignVertical: 'top' }]}
                placeholder="e.g. Keys verified, lead called and visit confirmed."
                value={completionRemarks}
                onChangeText={setCompletionRemarks}
                multiline
              />
              <View style={[styles.modalFooter, { marginTop: 18 }]}>
                <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setCompletingTask(null)}>
                  <Text style={styles.modalCancelText} numberOfLines={1}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleConfirmComplete} disabled={submittingComplete}>
                  {submittingComplete ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitText} numberOfLines={1}>Confirm Completed</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* FULL-SCREEN: Create Simple Task (Trial) */}
      <Modal visible={createOpen} animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.container}>
          <View style={styles.topBar}>
            <TouchableOpacity onPress={() => setCreateOpen(false)} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={20} color={themeTokens.colors.primaryDark} />
            </TouchableOpacity>
            <Text style={styles.topBarTitle}>Create New Task</Text>
            <View style={{ width: 32 }} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.inputLabel}>Task Title *</Text>
            <TextInput
              style={[styles.modalTextInput, { minHeight: 44, marginBottom: 12 }]}
              placeholder="e.g. Follow up with client or collect keys"
              value={newTitle}
              onChangeText={setNewTitle}
            />

            <Text style={styles.inputLabel}>Priority</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  onPress={() => setNewPriority(p)}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 8,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: newPriority === p ? '#1D4ED8' : '#CBD5E1',
                    backgroundColor: newPriority === p ? '#EFF6FF' : '#FFFFFF',
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: newPriority === p ? '#1D4ED8' : '#334155' }}>
                    {p.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <AutocompleteIdInput
              label="Link Client / Enquiry (Optional)"
              placeholder="Search enquiry or client..."
              value={newEnquiryId}
              onChangeId={(id, suggestion) => {
                setNewEnquiryId(id);
                if (suggestion?.title) setNewTargetClientName(suggestion.title);
                if (id) {
                  mobileApi.getEnquiry(id).then((enq: any) => {
                    if (enq?.customer_name) setNewTargetClientName(enq.customer_name);
                    if (enq?.customer_phone) setNewTargetClientPhone(enq.customer_phone);
                  }).catch(() => {});
                }
              }}
              entityType="enquiry"
            />

            <AutocompleteIdInput
              label="Link Property (Optional)"
              placeholder="Search property ID or society..."
              value={newPropertyId}
              onChangeId={(id) => setNewPropertyId(id)}
              entityType="property"
            />

            <Text style={[styles.inputLabel, { marginTop: 10 }]}>Notes / Details</Text>
            <TextInput
              style={[styles.modalTextInput, { minHeight: 90, textAlignVertical: 'top' }]}
              placeholder="Task notes or details..."
              value={newDesc}
              onChangeText={setNewDesc}
              multiline
            />
            <TouchableOpacity
              disabled={creatingTask}
              style={[styles.modalSubmitBtn, { marginTop: 16 }]}
              onPress={handleCreateTask}
            >
              <Text style={styles.modalSubmitText}>{creatingTask ? 'Creating...' : 'Create Task'}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FD',
    paddingTop: STATUSBAR_HEIGHT,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFF6FF',
  },
  backBtn: {
    padding: 6,
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFF6FF',
    gap: 8,
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    gap: 6,
  },
  tabPillActive: {
    backgroundColor: '#1D4ED8',
  },
  tabPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },
  tabPillTextActive: {
    color: '#FFFFFF',
  },
  tabCountBadge: {
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  tabCountBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  tabCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4B5563',
  },
  tabCountTextActive: {
    color: '#FFFFFF',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 16,
  },
  // Branch Notice Card matching Stitch Image 8
  branchNoticeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFF6FF',
    gap: 8,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  noticeHeaderRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  noticeIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noticeKicker: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.5,
  },
  noticeDate: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  noticeHeadline: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginTop: 2,
  },
  noticeBody: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },
  noticeLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  noticeLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  // Section Header matching Stitch Image 8
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.5,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#059669',
  },
  slaWatchText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97706',
  },
  // Operational Directive Card matching Stitch Image 8
  directiveCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFF6FF',
    gap: 12,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  directiveTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  assignedByText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1D4ED8',
    flex: 1,
  },
  timestampText: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  directiveTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
  },
  statusSlaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#1D4ED8',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  slaLabelText: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '500',
  },
  detailsBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  detailsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  gridCol: {
    flex: 1,
  },
  gridLabel: {
    fontSize: 11,
    color: '#9CA3AF',
    marginBottom: 2,
  },
  gridValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2937',
  },
  lockboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  lockboxText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  actionButtonsCol: {
    gap: 8,
    marginTop: 4,
  },
  // Dark slate button matching Stitch theme
  primaryActionButton: {
    backgroundColor: '#1D4ED8',
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  // Soft secondary button matching Stitch theme
  secondaryActionButton: {
    backgroundColor: '#EFF6FF',
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    color: '#1D4ED8',
    fontSize: 13,
    fontWeight: '700',
  },
  // Empty State
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EFF6FF',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#4B5563',
    marginTop: 8,
  },
  emptySubtitle: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
    textAlign: 'center',
  },
  // Notification cards
  notificationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EFF6FF',
    gap: 4,
  },
  notificationCardUnread: {
    backgroundColor: '#F5F6FB',
    borderColor: '#D4D7E8',
  },
  notifTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  notifTypePill: {
    backgroundColor: '#EFF6FF',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  notifTypeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  notifTime: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  notifTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
  },
  notifBody: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 16,
  },
  // Announcement Full Card
  announcementFullCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFF6FF',
    borderLeftWidth: 4,
    borderLeftColor: '#1D4ED8',
    gap: 6,
  },
  announcementHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  announcementAudience: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  announcementDate: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  announcementTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1F2937',
  },
  announcementBody: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },
  announcementAuthor: {
    fontSize: 11,
    color: '#9CA3AF',
    marginTop: 4,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalBox: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    maxHeight: '88%',
    gap: 12,
    elevation: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1F2937',
  },
  modalTaskTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
  },
  modalTextInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    alignItems: 'center',
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  modalSubmitBtn: {
    flex: 1.6,
    minHeight: 44,
    backgroundColor: '#1D4ED8',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  detailKey: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '600',
  },
  detailVal: {
    fontSize: 12,
    color: '#1F2937',
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
});
