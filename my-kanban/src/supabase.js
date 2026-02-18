import { createClient } from '@supabase/supabase-js'

// 替换为你刚才复制的 Project URL
const supabaseUrl = 'https://ahghoohaqxhfiwdlnfwq.supabase.co'

// 替换为你刚才复制的 anon key
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFoZ2hvb2hhcXhoZml3ZGxuZndxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNjk3NzcsImV4cCI6MjA4Njc0NTc3N30.zGDiFwauWAe2bZLsEZK7T_MYQ6j0Q6ML6vk1NA68Wlw'

// 创建并导出一个能和云端对话的“超级客户端”
export const supabase = createClient(supabaseUrl, supabaseKey)