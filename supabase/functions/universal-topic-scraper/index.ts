// access: owner — shared handler checks topic ownership, archive status and linked sources.
import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { handleTopicGather } from '../_shared/topicGather.ts';

serve(handleTopicGather);
