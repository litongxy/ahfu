---
id: SPEC-ahfu2-medical-records
companions:
  - '../../planning-artifacts/architecture/architecture-ahfu2-2026-06-29/ARCHITECTURE-SPINE.md'
  - '../../project-context.md'
sources:
  - '../../planning-artifacts/prds/prd-ahfu2-2026-06-29/prd.md'
---

> Canonical contract. This SPEC and the files in `companions:` are the complete, preservation-validated contract for what to build, test, and validate.

# 阿福病历功能

## Why

阿福需要把用户分散的症状、就诊、用药和检查报告收成可复用的长期健康上下文，让用户在后续咨询中不必反复解释，也让授权的医生、健康顾问或客服在最小必要范围内快速理解情况。这个需求同时是用户体验问题、医疗安全问题和敏感健康信息合规问题。

## Capabilities

- **CAP-1**
  - **intent:** 用户可以从“我的”进入病历，以上传、粘贴或手动填写的方式创建健康事件记录，并获得 OCR + AI 草稿辅助。
  - **success:** 只有经过用户确认或编辑后的记录才能保存为已确认病历；未确认草稿不会进入后续可用范围。

- **CAP-2**
  - **intent:** 用户可以查看、编辑、归档、删除，并控制已确认记录是否允许后续咨询参考。
  - **success:** 列表和详情的状态与服务端记录一致；被删除的记录不再参与任何产品用途。

- **CAP-3**
  - **intent:** 阿福可以在后续聊天中按用户授权参考相关病历，并明确提示这次回答引用了历史记录。
  - **success:** 用户关闭本次引用后，该轮聊天不再包含病历上下文。

- **CAP-4**
  - **intent:** 用户可以授权医生、健康顾问或客服查看病历摘要，并设置有效期、撤回和角色范围。
  - **success:** 未授权默认不可见；每次查看都可审计，撤回后不能继续查看。

- **CAP-5**
  - **intent:** 检查报告相关内容可以复用现有报告分析结果，内部咨询上下文可以基于已确认且允许使用的记录形成更完整参考。
  - **success:** 病历只存 reportId 链接，不复制报告解析；只有符合条件的记录才会影响聊天或内部画像。

## Constraints

- 病历数据是敏感健康信息，create / OCR / AI 整理 / 后续引用 / staff summary 都需要已认证身份、服务端 consent、所有权或角色检查，以及可审计留痕。
- 现有报告分析仍是检查报告的唯一真源；病历可以引用 `reportId`，但不能重做或重拥有指标解析、异常规则或报告 AI 分析。
- 主要实现范围是阿福主健康助手，不包含 `ai-job-gitee` 子项目。
- 已确认且未删除的记录才可进入聊天引用或授权摘要；草稿、已删除记录不得进入这些路径。

## Non-goals

- 不做完整医院 EMR / HIS。
- 不做在线诊断或处方。
- 不做保险、医保或多机构自动同步。
- 不做家庭成员病历管理。
- 不做强医疗提醒或病历数据导出 PDF。

## Success signal

- 用户能从“我的”创建一条病历，稍后在聊天里看到它被明确引用，也能把摘要授权给指定工作人员查看并撤回授权。
- 未确认、已删除或未授权的数据不会出现在聊天和摘要里。

