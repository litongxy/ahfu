<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'

type ColumnKey = 'code' | 'name' | 'businessType' | 'creator' | 'createdAt'

interface AccountingSubject {
  id: string
  code: string
  name: string
  businessType: string
  creator: string
  createdAt: string
}

interface ColumnOption {
  key: ColumnKey
  label: string
  minWidth: number
  visible: boolean
}

interface PageQuery {
  keyword: string
  pageNum: number
  pageSize: number
}

interface PageResult<T> {
  list: T[]
  total: number
}

const baseSubjects: AccountingSubject[] = [
  { id: '1', code: 'KJZT60000006', name: '测试管理单元关联', businessType: '金属采选', creator: '王衍鑫', createdAt: '2026-07-30 09:06:59' },
  { id: '2', code: 'KJZT60000005', name: '测试会计主体关联5', businessType: '金属冶炼', creator: '王衍鑫', createdAt: '2026-07-28 19:02:27' },
  { id: '3', code: 'KJZT60000004', name: '测试关联3', businessType: '金属冶炼', creator: '王衍鑫', createdAt: '2026-07-28 17:13:05' },
  { id: '4', code: 'KJZT60000003', name: '测试关联1', businessType: '金属冶炼', creator: '王衍鑫', createdAt: '2026-07-28 16:58:36' },
  { id: '5', code: 'KJZT60000002', name: '测试关联', businessType: '金属冶炼', creator: '王衍鑫', createdAt: '2026-07-28 16:52:10' },
  { id: '6', code: 'KJZT60000001', name: '会计主体B', businessType: '金属冶炼', creator: '丰硕', createdAt: '2026-07-28 16:47:42' },
  { id: '7', code: '1225034343', name: '五矿集团本部', businessType: '金属冶炼', creator: '-', createdAt: '2026-07-15 19:16:09' },
  { id: '8', code: 'LE0002', name: '上海宝冶建筑装饰有限公司', businessType: '金属冶炼', creator: '单晶', createdAt: '2026-07-13 16:22:02' },
  { id: '9', code: 'LE0001', name: '上海宝冶冶金工程有限公司', businessType: '金属冶炼', creator: '单晶', createdAt: '2026-07-13 16:21:13' },
  { id: '10', code: 'KJZT50000012', name: '华东有色金属事业部', businessType: '金属采选', creator: '陈明', createdAt: '2026-07-12 11:08:26' },
]

const generatedSubjects: AccountingSubject[] = Array.from({ length: 109 }, (_, index) => {
  const serial = index + 11
  const day = String(11 - (index % 10)).padStart(2, '0')
  const hour = String(8 + (index % 10)).padStart(2, '0')
  return {
    id: String(serial),
    code: `KJZT${String(50000000 - serial).padStart(8, '0')}`,
    name: `区域会计主体${serial}`,
    businessType: ['金属冶炼', '金属采选', '建筑安装', '贸易服务'][index % 4],
    creator: ['王衍鑫', '陈明', '单晶', '丰硕'][index % 4],
    createdAt: `2026-07-${day} ${hour}:20:16`,
  }
})

const allSubjects = [...baseSubjects, ...generatedSubjects]

const dialogVisible = ref(true)
const loading = ref(false)
const keywordInput = ref('')
const keyword = ref('')
const currentPage = ref(1)
const pageSize = ref(50)
const total = ref(0)
const tableData = ref<AccountingSubject[]>([])
const draftSelectedId = ref('')
const confirmedSubject = ref<AccountingSubject | null>(null)
let requestSequence = 0

const columns = reactive<ColumnOption[]>([
  { key: 'code', label: '编码', minWidth: 150, visible: true },
  { key: 'name', label: '名称', minWidth: 170, visible: true },
  { key: 'businessType', label: '业态', minWidth: 145, visible: true },
  { key: 'creator', label: '创建人', minWidth: 145, visible: true },
  { key: 'createdAt', label: '创建时间', minWidth: 170, visible: true },
])

const visibleColumns = computed(() => columns.filter((column) => column.visible))
const visibleColumnCount = computed(() => visibleColumns.value.length)
const selectedSubject = computed(() => allSubjects.find((item) => item.id === draftSelectedId.value) ?? null)
const confirmedLabel = computed(() => confirmedSubject.value
  ? `${confirmedSubject.value.code} / ${confirmedSubject.value.name}`
  : '请选择会计主体')

function delay(duration: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, duration))
}

// Replace this mock with the real request function. The page only depends on list and total.
async function requestAccountingSubjects(query: PageQuery): Promise<PageResult<AccountingSubject>> {
  await delay(260)
  const searchText = query.keyword.trim().toLowerCase()
  const filtered = allSubjects.filter((item) => {
    if (!searchText) return true
    return item.code.toLowerCase().includes(searchText) || item.name.toLowerCase().includes(searchText)
  })
  const start = (query.pageNum - 1) * query.pageSize
  return {
    list: filtered.slice(start, start + query.pageSize),
    total: filtered.length,
  }
}

async function loadTableData() {
  const sequence = ++requestSequence
  loading.value = true
  try {
    const result = await requestAccountingSubjects({
      keyword: keyword.value,
      pageNum: currentPage.value,
      pageSize: pageSize.value,
    })
    if (sequence !== requestSequence) return
    tableData.value = result.list
    total.value = result.total
  } catch {
    if (sequence !== requestSequence) return
    tableData.value = []
    total.value = 0
    ElMessage.error('会计主体加载失败，请稍后重试')
  } finally {
    if (sequence === requestSequence) loading.value = false
  }
}

function openDialog() {
  draftSelectedId.value = confirmedSubject.value?.id ?? ''
  dialogVisible.value = true
  loadTableData()
}

function closeDialog() {
  dialogVisible.value = false
}

function handleSearch() {
  keyword.value = keywordInput.value.trim()
  currentPage.value = 1
  loadTableData()
}

function handleResetSearch() {
  if (!keywordInput.value && !keyword.value) return
  keywordInput.value = ''
  keyword.value = ''
  currentPage.value = 1
  loadTableData()
}

function handleSizeChange(size: number) {
  pageSize.value = size
  currentPage.value = 1
  loadTableData()
}

function handleCurrentChange(page: number) {
  currentPage.value = page
  loadTableData()
}

function selectRow(row: AccountingSubject) {
  draftSelectedId.value = row.id
}

function confirmSelection() {
  if (!selectedSubject.value) {
    ElMessage.warning('请选择会计主体')
    return
  }
  confirmedSubject.value = selectedSubject.value
  dialogVisible.value = false
  ElMessage.success('会计主体选择成功')
}

function resetColumns() {
  columns.forEach((column) => {
    column.visible = true
  })
}

function clearConfirmedSubject() {
  confirmedSubject.value = null
  draftSelectedId.value = ''
}

onMounted(loadTableData)
</script>

<template>
  <div class="accounting-page">
    <aside class="page-sidebar">
      <div class="system-name">
        <span class="system-mark">财</span>
        <span>财务管理平台</span>
      </div>
      <div class="nav-section">业务管理</div>
      <button class="nav-item" type="button">总账管理</button>
      <button class="nav-item is-active" type="button">凭证处理</button>
      <button class="nav-item" type="button">期末处理</button>
      <div class="nav-section">基础资料</div>
      <button class="nav-item" type="button">会计主体</button>
      <button class="nav-item" type="button">会计科目</button>
    </aside>

    <div class="page-workspace">
      <header class="page-topbar">
        <span>凭证处理 / 新增凭证</span>
        <span class="user-name">系统管理员</span>
      </header>

      <main class="page-content">
        <div class="page-heading">
          <div>
            <h1>新增凭证</h1>
            <p>填写凭证信息并选择所属会计主体。</p>
          </div>
          <span class="draft-status">草稿</span>
        </div>

        <section class="form-section">
          <div class="section-title">基本信息</div>
          <div class="form-grid">
            <label class="form-field">
              <span>凭证日期</span>
              <el-date-picker type="date" placeholder="请选择日期" />
            </label>
            <label class="form-field">
              <span>凭证类型</span>
              <el-select model-value="记账凭证">
                <el-option label="记账凭证" value="记账凭证" />
              </el-select>
            </label>
            <div class="form-field form-field--wide">
              <span><i>*</i>会计主体</span>
              <div class="subject-field">
                <strong :class="{ 'is-placeholder': !confirmedSubject }">{{ confirmedLabel }}</strong>
                <div class="subject-actions">
                  <el-button v-if="confirmedSubject" link type="danger" @click="clearConfirmedSubject">清除</el-button>
                  <el-button type="primary" @click="openDialog">选择</el-button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>

    <el-dialog
      v-model="dialogVisible"
      class="accounting-dialog"
      title="会计主体"
      width="940px"
      top="3.5vh"
      :close-on-click-modal="false"
      :close-on-press-escape="true"
      :destroy-on-close="false"
      @closed="draftSelectedId = confirmedSubject?.id ?? ''"
    >
      <div class="dialog-toolbar">
        <div class="selection-state">
          <template v-if="selectedSubject">
            已选择：<strong>{{ selectedSubject.name }}</strong>
          </template>
        </div>

        <div class="toolbar-actions">
          <el-input
            v-model="keywordInput"
            class="search-input"
            clearable
            placeholder="搜索名称或编码"
            aria-label="搜索名称或编码"
            @keyup.enter="handleSearch"
            @clear="handleResetSearch"
          >
            <template #append>
              <el-button aria-label="搜索" @click="handleSearch">搜索</el-button>
            </template>
          </el-input>

          <el-popover placement="bottom-end" :width="220" trigger="click">
            <template #reference>
              <el-button class="column-button">
                <span class="setting-symbol" aria-hidden="true">⚙</span>
                列配置
              </el-button>
            </template>
            <div class="column-panel">
              <div class="column-panel__header">
                <span>显示列</span>
                <el-button link type="primary" @click="resetColumns">重置</el-button>
              </div>
              <el-checkbox
                v-for="column in columns"
                :key="column.key"
                v-model="column.visible"
                :disabled="column.visible && visibleColumnCount === 1"
              >
                {{ column.label }}
              </el-checkbox>
            </div>
          </el-popover>
        </div>
      </div>

      <el-table
        v-loading="loading"
        :data="tableData"
        :row-key="(row: AccountingSubject) => row.id"
        :height="404"
        class="subject-table"
        highlight-current-row
        empty-text="暂无符合条件的数据"
        @row-click="selectRow"
        @row-dblclick="confirmSelection"
      >
        <el-table-column width="52" align="center" fixed="left">
          <template #default="{ row }: { row: AccountingSubject }">
            <el-radio
              v-model="draftSelectedId"
              :value="row.id"
              :aria-label="`选择${row.name}`"
              @click.stop
            >
              <span class="visually-hidden">选择{{ row.name }}</span>
            </el-radio>
          </template>
        </el-table-column>

        <el-table-column
          v-for="column in visibleColumns"
          :key="column.key"
          :prop="column.key"
          :label="column.label"
          :min-width="column.minWidth"
          show-overflow-tooltip
        />
      </el-table>

      <div class="table-pagination">
        <span>共 {{ total }} 条</span>
        <el-pagination
          :current-page="currentPage"
          :page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="sizes, prev, pager, next"
          background
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>

      <template #footer>
        <div class="dialog-footer">
          <el-button @click="closeDialog">取消</el-button>
          <el-button type="primary" @click="confirmSelection">确定</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
:global(*) {
  box-sizing: border-box;
}

.accounting-page {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  color: #202735;
  background: #f4f5f7;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}

.page-sidebar {
  min-height: 100vh;
  padding: 20px 14px;
  color: #c8d0dc;
  background: #252e3b;
}

.system-name {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 0 10px;
  color: #fff;
  font-size: 16px;
  font-weight: 650;
}

.system-mark {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: #fff;
  background: #216ff4;
  border-radius: 4px;
  font-size: 13px;
}

.nav-section {
  margin: 26px 12px 8px;
  color: #7f8b9d;
  font-size: 11px;
}

.nav-item {
  width: 100%;
  min-height: 40px;
  padding: 0 14px;
  color: #b9c2cf;
  background: transparent;
  border: 0;
  border-radius: 4px;
  text-align: left;
  cursor: pointer;
}

.nav-item:hover,
.nav-item.is-active {
  color: #fff;
  background: #333e4e;
}

.page-workspace {
  min-width: 0;
}

.page-topbar {
  height: 58px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 28px;
  color: #687386;
  background: #fff;
  border-bottom: 1px solid #e2e5ea;
  font-size: 13px;
}

.user-name {
  color: #364153;
}

.page-content {
  width: min(1080px, calc(100% - 48px));
  margin: 0 auto;
  padding: 28px 0;
}

.page-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: 20px;
}

.page-heading h1 {
  margin: 0;
  font-size: 23px;
  font-weight: 650;
  letter-spacing: 0;
}

.page-heading p {
  margin: 6px 0 0;
  color: #727d8e;
  font-size: 13px;
}

.draft-status {
  padding: 5px 10px;
  color: #7b5a15;
  background: #fff5d9;
  border: 1px solid #f0dfad;
  border-radius: 4px;
  font-size: 12px;
}

.form-section {
  background: #fff;
  border: 1px solid #dfe3e9;
  border-radius: 6px;
}

.section-title {
  min-height: 54px;
  display: flex;
  align-items: center;
  padding: 0 22px;
  border-bottom: 1px solid #e8eaee;
  font-size: 15px;
  font-weight: 650;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 22px 28px;
  padding: 24px 22px 30px;
}

.form-field {
  min-width: 0;
  display: grid;
  gap: 8px;
  color: #3d4758;
  font-size: 13px;
}

.form-field--wide {
  grid-column: 1 / -1;
}

.form-field i {
  margin-right: 4px;
  color: #df4141;
  font-style: normal;
}

.subject-field {
  min-height: 40px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 4px 5px 4px 11px;
  border: 1px solid #d6dbe3;
  border-radius: 4px;
}

.subject-field strong {
  min-width: 0;
  overflow: hidden;
  color: #303b4e;
  font-size: 13px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subject-field strong.is-placeholder {
  color: #a2a9b3;
}

.subject-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
}

.dialog-toolbar {
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.selection-state {
  min-width: 0;
  overflow: hidden;
  color: #7a8492;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.selection-state strong {
  color: #216ff4;
  font-weight: 500;
}

.toolbar-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
}

.search-input {
  width: 280px;
}

.column-button {
  padding: 0 8px;
  color: #5f6978;
  border-color: transparent;
}

.column-button:hover {
  color: #216ff4;
  background: transparent;
  border-color: transparent;
}

.setting-symbol {
  margin-right: 5px;
  font-size: 14px;
}

.column-panel {
  display: grid;
  gap: 5px;
}

.column-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 3px;
  padding-bottom: 7px;
  color: #555f6f;
  border-bottom: 1px solid #edf0f3;
  font-size: 12px;
}

.column-panel :deep(.el-checkbox) {
  margin-right: 0;
}

.subject-table {
  width: 100%;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.table-pagination {
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 18px 0 30px;
  color: #3f4856;
  border-top: 1px solid #ebeef2;
  font-size: 13px;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

:global(.accounting-dialog) {
  max-width: calc(100vw - 32px);
  margin-bottom: 3.5vh;
  overflow: hidden;
  border-radius: 7px;
  box-shadow: 0 20px 56px rgba(21, 30, 44, 0.24);
}

:global(.accounting-dialog .el-dialog__header) {
  height: 50px;
  display: flex;
  align-items: center;
  margin: 0;
  padding: 0 16px;
  background: #f5f5f6;
  border-bottom: 1px solid #eceef1;
}

:global(.accounting-dialog .el-dialog__title) {
  color: #1f2632;
  font-size: 16px;
  font-weight: 650;
  line-height: 1;
}

:global(.accounting-dialog .el-dialog__headerbtn) {
  top: 0;
  width: 50px;
  height: 50px;
}

:global(.accounting-dialog .el-dialog__body) {
  padding: 0 16px;
}

:global(.accounting-dialog .el-dialog__footer) {
  min-height: 58px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 10px 18px;
  border-top: 1px solid #e6e9ed;
}

:global(.accounting-dialog .el-table) {
  --el-table-header-bg-color: #f5f5f6;
  --el-table-header-text-color: #252c38;
  --el-table-row-hover-bg-color: #f3f7ff;
  --el-table-current-row-bg-color: #eef4ff;
  --el-table-border-color: #e5e8ed;
  font-size: 13px;
}

:global(.accounting-dialog .el-table th.el-table__cell) {
  height: 42px;
  padding: 0;
  font-weight: 650;
}

:global(.accounting-dialog .el-table td.el-table__cell) {
  height: 40px;
  padding: 0;
}

:global(.accounting-dialog .el-radio) {
  height: 18px;
  margin-right: 0;
}

:global(.accounting-dialog .el-radio__label) {
  width: 0;
  padding-left: 0;
  overflow: hidden;
}

:global(.accounting-dialog .el-pagination.is-background .el-pager li.is-active) {
  background: #216ff4;
}

:global(.accounting-dialog .el-button--primary) {
  --el-button-bg-color: #216ff4;
  --el-button-border-color: #216ff4;
  --el-button-hover-bg-color: #155dde;
  --el-button-hover-border-color: #155dde;
}

:global(.el-overlay-dialog) {
  overflow: auto;
}

@media (max-width: 760px) {
  .accounting-page {
    grid-template-columns: 1fr;
  }

  .page-sidebar {
    display: none;
  }

  .page-topbar {
    padding: 0 16px;
  }

  .page-content {
    width: calc(100% - 24px);
    padding-top: 20px;
  }

  .form-grid {
    grid-template-columns: 1fr;
    padding: 18px 16px 24px;
  }

  .form-field--wide {
    grid-column: auto;
  }

  .dialog-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 8px;
    padding: 10px 0;
  }

  .toolbar-actions {
    width: 100%;
  }

  .search-input {
    min-width: 0;
    width: 100%;
  }

  .column-button {
    flex: 0 0 auto;
  }

  .table-pagination {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
    padding: 10px 8px;
  }

  .table-pagination :deep(.el-pagination) {
    width: 100%;
    overflow-x: auto;
  }

  :global(.accounting-dialog .el-dialog__body) {
    padding: 0 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  :global(.el-dialog),
  :global(.el-overlay) {
    transition: none !important;
  }
}
</style>
